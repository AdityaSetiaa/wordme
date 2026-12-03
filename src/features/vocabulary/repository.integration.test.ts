import { afterAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { getSession, gradeSession, practiceOverview, practiceStats, startSession } from "../practice/service";
import { closeDatabase, database } from "../../lib/db";
import { DEFAULT_SETTINGS, normalizeWord, type Word } from "./catalog";
import {
  account, clearHistory, dailyKey, getSettings, library, mutateWord, readDaily, recordSeen, seenIds,
  setPreference, storeDaily, viewWord, vocabularyCollections,
} from "./repository";

const uri = process.env.WORDME_TEST_MONGO_URI;
const dbName = "wordme_test_" + randomUUID().replaceAll("-", "");

describe.skipIf(!uri)("MongoDB vocabulary repository", () => {
  if (!uri) return;
  if (!/^mongodb:\/\/127\.0\.0\.1:\d+$/.test(uri)) throw new Error("Tests require a disposable loopback MongoDB");
  process.env.MONGODB_URI = uri;
  process.env.MONGODB_DATABASE = dbName;
  process.env.MONGODB_DB = dbName;

  afterAll(async () => {
    if (process.env.MONGODB_DATABASE === dbName && process.env.MONGODB_DB === dbName) await database().dropDatabase();
    await closeDatabase();
  });

  const word: Word = {
    id: "taciturn", word: "taciturn", senseId: "noun-one", definition: "Habitually quiet.",
    example: "She was taciturn through the meeting.", partOfSpeech: "adjective", discoveryCategories: ["general"],
    synonyms: [], antonyms: [], source: { provider: "wordnet", retrievedAt: 1, url: "https://en-word.net/" },
  };
  const all = { q: "", filter: "all", page: 1, sort: "newest" } as const;

  test("durable lifecycle, owner isolation, one winner, migrations and daily preview", async () => {
    const race = await Promise.all(Array.from({ length: 5 }, () => recordSeen("a", word)));
    expect(race.filter(Boolean)).toHaveLength(1);
    expect(await viewWord("b", word.id)).toBeNull();
    expect(await recordSeen("b", { ...word, example: undefined })).not.toBeNull();
    expect((await viewWord("b", word.id))?.word.example).toBe(word.example);
    await Promise.all([mutateWord("a", word.id, "favorite", true), mutateWord("a", word.id, "learned", true)]);
    expect((await library("a", { ...all, q: "Q[uiet" })).total).toBe(0);
    expect((await library("a", { ...all, q: "quiet", filter: "bookmarked" })).words[0]).toMatchObject({ learned: true });
    expect((await viewWord("b", word.id))?.collected).toMatchObject({ learned: false, isFavorite: false });

    expect(await seenIds("a", true)).toEqual([]);
    await mutateWord("a", word.id, "remove");
    expect(await seenIds("a", true)).toEqual([word.id]);
    expect((await library("a", all)).total).toBe(0);
    expect((await library("a", { ...all, filter: "removed" })).total).toBe(1);
    expect(await seenIds("a")).toEqual([word.id]);
    expect(await recordSeen("a", word)).toBeNull();
    await mutateWord("a", word.id, "restore");
    expect((await viewWord("a", word.id))?.collected?.isFavorite).toBe(true);
    await mutateWord("a", word.id, "forget");
    expect(await seenIds("a")).toEqual([]);
    expect(await recordSeen("a", word)).not.toBeNull();

    const { settings } = vocabularyCollections();
    await settings.insertOne({ ownerId: "a", enabled: [], difficulties: ["advanced"] });
    expect(await getSettings("a")).toMatchObject({ enabled: ["general"], difficulties: ["advanced", "c2_plus", "rare", "very_rare"] });
    await Promise.all([setPreference("a", "enabled", "general", false), setPreference("a", "styles", "literary", false)]);
    expect(await getSettings("a")).toMatchObject({ enabled: [], styles: ["everyday", "formal", "poetic"] });
    await clearHistory("a", false);
    expect(await seenIds("a")).toEqual([]);
    expect(await seenIds("b")).toEqual([word.id]);
    expect((await getSettings("a")).enabled).toEqual([]);

    const key = dailyKey(DEFAULT_SETTINGS);
    const previews = await Promise.all([
      storeDaily("c", key, word),
      storeDaily("c", key, { ...word, id: "quiet", word: "quiet" }),
    ]);
    expect(previews[0]?.word.id).toBe(previews[1]?.word.id);
    expect((await readDaily("c", key))?.collected).toBeNull();
    expect((await account("c")).counts).toMatchObject({ collected: 0, today: 0 });
    expect(await mutateWord("c", previews[0]!.word.id, "save")).toBe(true);
    expect((await account("c")).counts).toMatchObject({ collected: 1, today: 1 });
  }, 15_000);
  test("FSRS review writes and objective grading persist once, and removed cards are suspended", async () => {
    const owner = "practice-owner";
    const another = "other-practice-owner";
    const sample = [
      ["canal", "A long artificial waterway.", "The narrow canal crossed the town.", "waterway"],
      ["orchard", "An area planted with fruit trees.", "We walked through the orchard after lunch.", "grove"],
      ["helmet", "A hard protective covering for the head.", "She fastened her helmet before the race.", "headgear"],
      ["blanket", "A large covering used for warmth.", "The baby slept under a warm blanket.", "coverlet"],
    ];
    for (const [id, definition, example, synonym] of sample) {
      const item: Word = { ...word, id, word: id, definition, example, synonyms: [synonym], partOfSpeech: "noun", tier: "medium" };
      await recordSeen(owner, item);
    }
    const now = Date.now() + 800;
    expect((await practiceOverview(owner, now)).due).toBe(4);
    const flash = await startSession(owner, "flashcards", now);
    expect(flash.total).toBe(4);
    const flashId = flash.question!.id;
    const [first, duplicate] = await Promise.all([
      gradeSession(owner, flash.id, flashId, "good", now),
      gradeSession(owner, flash.id, flashId, "good", now),
    ]);
    expect(first.graded.dueAt).toBeGreaterThan(now);
    expect(first.graded.dueAt).toBe(duplicate.graded.dueAt);
    const reviewed = await database().collection("vocab_review_cards").findOne({ ownerId: owner, version: 1 });
    expect(reviewed?.state.reps).toBe(1);
    expect(await database().collection("vocab_practice_events").countDocuments({ ownerId: owner })).toBe(1);
    expect((await getSession(owner, flash.id)).answered).toBe(1);
    await expect(getSession(another, flash.id)).rejects.toThrow("Practice session unavailable");

    const current = (await getSession(owner, flash.id)).question!;
    const id = normalizeWord(current.prompt);
    await mutateWord(owner, id, "remove");
    expect((await practiceOverview(owner, now)).due).toBe(2);
    await expect(gradeSession(owner, flash.id, current.id, "easy", now)).rejects.toThrow("no longer active");
    await mutateWord(owner, id, "restore");
    expect((await practiceOverview(owner, now)).due).toBe(3);

    const sentences = await startSession(owner, "sentences", now);
    const original = sample.find(([wordId, , example]) => example.replace(wordId, "____") === sentences.question?.prompt);
    expect(original).toBeDefined();
    const graded = await gradeSession(owner, sentences.id, sentences.question!.id, original![0], now);
    expect(graded.graded.correct).toBe(true);
    expect((await practiceStats(owner, now)).accuracy).toEqual({ correct: 1, total: 1 });
    expect((await practiceStats(another, now)).accuracy).toEqual({ correct: 0, total: 0 });
    await mutateWord(owner, original![0], "forget");
    expect((await practiceStats(owner, now)).accuracy).toEqual({ correct: 0, total: 0 });
    await clearHistory(owner, false);
    expect((await practiceOverview(owner, now)).due).toBe(0);
  }, 20_000);

});
