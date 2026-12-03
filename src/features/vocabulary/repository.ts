import { wordOutput } from "./word-policy";
import { MongoServerError, type Collection, type Document, type Filter, type ObjectId } from "mongodb";
import { database } from "../../lib/db";
import {
  DEFAULT_SETTINGS, migrateSettings, type CollectedWord, type DiscoveryCategory, type UserWord, type VocabSettings, type Word, type WordEnrichment,
} from "./catalog";
import { pageSize, type Account, type LibraryQuery, type LibraryResult, type WordView } from "./account-types";

type Canonical = Omit<Word, "discoveryCategories"> & { _id: string };
type Progress = UserWord & { ownerId: string; discoveryCategories: DiscoveryCategory[] };
type Daily = { key: string; wordId: string; category: DiscoveryCategory };
type Settings = Partial<VocabSettings> & { ownerId: string; schemaVersion?: number; daily?: Daily; dailyGoal?: number };

let indexInit: Promise<void> | undefined;

export function vocabularyCollections() {
  const db = database();
  return {
    words: db.collection<Canonical>("vocab_words"),
    progress: db.collection<Progress>("vocab_user_words"),
    settings: db.collection<Settings>("vocab_settings"),
  };
}

async function ready() {
  const collections = vocabularyCollections();
  indexInit ??= Promise.all([
    collections.progress.createIndex({ ownerId: 1, wordId: 1 }, { unique: true }),
    collections.progress.createIndex({ ownerId: 1, removedAt: 1, firstSeenAt: -1 }),
    collections.settings.createIndex({ ownerId: 1 }, { unique: true }),
  ]).then(() => undefined).catch((error) => {
    indexInit = undefined;
    throw error;
  });
  await indexInit;
  return collections;
}

function unpack(word: Canonical, discoveryCategories: DiscoveryCategory[]): Word {
  const { _id, ...item } = word;
  return wordOutput({ ...item, id: _id, discoveryCategories });
}

function collected(word: Canonical, progress: Progress): CollectedWord {
  const { firstSeenAt, lastSeenAt, isFavorite, learned, removedAt, discoveryCategories } = progress;
  return { ...unpack(word, discoveryCategories), firstSeenAt, lastSeenAt, isFavorite, learned, removedAt };
}

async function join(words: Collection<Canonical>, entries: Progress[]) {
  const records = await words.find({ _id: { $in: entries.map((entry) => entry.wordId) } }).toArray();
  const byId = new Map(records.map((word) => [word._id, word]));
  return entries.flatMap((entry) => {
    const found = byId.get(entry.wordId);
    return found ? [collected(found, entry)] : [];
  });
}

const duplicate = (error: unknown) => error instanceof MongoServerError && error.code === 11000;

export async function getSettings(ownerId: string): Promise<VocabSettings> {
  const { settings } = await ready();
  const previous = await settings.findOne({ ownerId });
  const current = migrateSettings(previous);
  if (previous && previous.schemaVersion !== 1) {
    await settings.updateOne({ _id: previous._id, schemaVersion: { $ne: 1 } }, { $set: { ...current.settings, schemaVersion: 1 } });
  }
  return current.settings;
}

export async function updateSettings(ownerId: string, changes: Partial<VocabSettings>) {
  const { settings } = await ready();
  await getSettings(ownerId);
  const base = Object.fromEntries(Object.entries(DEFAULT_SETTINGS).filter(([key]) => !Object.hasOwn(changes, key)));
  try {
    await settings.updateOne({ ownerId }, {
      $set: { ...changes, schemaVersion: 1 },
      $setOnInsert: base,
    }, { upsert: true });
  } catch (error) {
    if (!duplicate(error)) throw error;
    await settings.updateOne({ ownerId }, { $set: changes });
  }
}

export async function setPreference(ownerId: string, key: keyof VocabSettings, value: string, enabled: boolean) {
  const { settings } = await ready();
  await updateSettings(ownerId, {});
  await settings.updateOne({ ownerId }, enabled ? { $addToSet: { [key]: value } } : { $pull: { [key]: value } });
}

export async function getDailyGoal(ownerId: string) {
  const { settings } = await ready();
  const goal = (await settings.findOne({ ownerId }, { projection: { dailyGoal: 1 } }))?.dailyGoal;
  return typeof goal === "number" && Number.isInteger(goal) && goal >= 1 && goal <= 50 ? goal : 5;
}

export async function setDailyGoal(ownerId: string, dailyGoal: number) {
  const { settings } = await ready();
  await updateSettings(ownerId, {});
  await settings.updateOne({ ownerId }, { $set: { dailyGoal } });
}

export async function seenIds(ownerId: string, removedOnly = false) {
  const { progress } = await ready();
  return progress.distinct("wordId", removedOnly ? { ownerId, removedAt: { $ne: null } } : { ownerId });
}

async function recordCanonical(word: Word) {
  const { words } = await ready();
  const { id, ...fields } = word;
  delete (fields as Partial<Word>).discoveryCategories;
  // Once a sense is collected, retain its exact definition, example and provenance for future reviews.
  try {
    await words.updateOne({ _id: id }, { $setOnInsert: { ...fields, id } }, { upsert: true });
  } catch (error) {
    if (!duplicate(error)) throw error;
  }
  return (await words.findOne({ _id: id }))!;
}

export async function recordSeen(ownerId: string, word: Word): Promise<CollectedWord | null> {
  const { progress } = await ready();
  const canonical = await recordCanonical(word);
  const now = Date.now();
  const entry: Progress = { ownerId, wordId: word.id, firstSeenAt: now, lastSeenAt: now,
    isFavorite: false, learned: false, removedAt: null, discoveryCategories: word.discoveryCategories };
  try {
    const result = await progress.updateOne({ ownerId, wordId: word.id }, { $setOnInsert: entry }, { upsert: true });
    return result.upsertedCount ? collected(canonical, entry) : null;
  } catch (error) {
    if (!duplicate(error)) throw error;
    return null;
  }
}

export async function storeEnrichment(word: Word, enrichment: WordEnrichment) {
  const { words } = await ready();
  return (await words.updateOne({ _id: word.id, senseId: word.senseId, definition: word.definition }, {
    $set: { enrichment },
  })).matchedCount > 0;
}

export async function viewWord(ownerId: string, id: string): Promise<WordView | null> {
  const { words, progress, settings } = await ready();
  const [entry, canonical] = await Promise.all([progress.findOne({ ownerId, wordId: id }), words.findOne({ _id: id })]);
  if (!canonical) return null;
  if (entry) {
    const item = collected(canonical, entry);
    return { word: item, collected: item };
  }
  const daily = (await settings.findOne({ ownerId }, { projection: { daily: 1 } }))?.daily;
  if (!daily || daily.wordId !== id || daily.key !== dailyKey(await getSettings(ownerId))) return null;
  return { word: unpack(canonical, [daily.category]), collected: null };
}

export async function mutateWord(ownerId: string, id: string, operation: string, value?: boolean) {
  const { progress } = await ready();
  const filter = { ownerId, wordId: id };
  if (operation === "forget") {
    const previous = await progress.findOneAndDelete(filter);
    if (!previous) return false;
    const old = { ownerId, membershipId: previous._id };
    await Promise.all([
      database().collection("vocab_review_cards").deleteMany(old),
      database().collection("vocab_practice_events").deleteMany(old),
      database().collection<{ ownerId: string; questions: { membershipId: ObjectId }[] }>("vocab_practice_sessions")
        .updateMany({ ownerId }, { $pull: { questions: { membershipId: previous._id } } }),
    ]);
    return true;
  }
  if (operation === "restore") return (await progress.updateOne(filter, { $set: { removedAt: null } })).matchedCount > 0;
  if (operation === "remove") {
    await progress.updateOne({ ...filter, removedAt: null }, { $set: { removedAt: Date.now() } });
    return !!await progress.findOne(filter, { projection: { _id: 1 } });
  }
  if (operation === "view") {
    return (await progress.updateOne({ ...filter, removedAt: null }, { $max: { lastSeenAt: Date.now() } })).matchedCount > 0;
  }
  if (operation === "save" || operation === "favorite" || operation === "learned") {
    const view = await viewWord(ownerId, id);
    if (!view || view.collected?.removedAt != null) return false;
    if (!view.collected) await recordSeen(ownerId, view.word);
    if (operation === "save") return true;
    const field = operation === "favorite" ? "isFavorite" : "learned";
    return (await progress.updateOne({ ...filter, removedAt: null }, { $set: { [field]: value === true } })).matchedCount > 0;
  }
  return false;
}

export async function clearHistory(ownerId: string, resetSettings: boolean) {
  const { progress } = await ready();
  await Promise.all([
    progress.deleteMany({ ownerId }),
    database().collection("vocab_research_runs").deleteMany({ ownerId }),
    database().collection("vocab_review_cards").deleteMany({ ownerId }),
    database().collection("vocab_practice_events").deleteMany({ ownerId }),
    database().collection("vocab_practice_sessions").deleteMany({ ownerId }),
  ]);
  if (resetSettings) await updateSettings(ownerId, DEFAULT_SETTINGS);
}

export async function library(ownerId: string, query: LibraryQuery): Promise<LibraryResult> {
  const { progress } = await ready();
  const filter: Filter<Progress> = { ownerId, removedAt: query.filter === "removed" ? { $ne: null } : null };
  if (query.category) filter.discoveryCategories = query.category;
  if (query.filter === "bookmarked") filter.isFavorite = true;
  if (query.filter === "learned" || query.filter === "learning") filter.learned = query.filter === "learned";

  const needle = query.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pipeline: Document[] = [
    { $match: filter },
    { $lookup: { from: "vocab_words", localField: "wordId", foreignField: "_id", as: "word" } },
    { $unwind: "$word" },
  ];
  if (needle) {
    const pattern = new RegExp(needle, "i");
    pipeline.push({ $match: { $or: [{ "word.word": pattern }, { "word.definition": pattern }] } });
    pipeline.push({ $set: { spellingMatch: { $regexMatch: { input: "$word.word", regex: pattern } } } });
  }
  const sort: Document = needle ? { spellingMatch: -1 } : {};
  if (query.sort === "alphabetical") sort["wordId"] = 1;
  else sort.firstSeenAt = query.sort === "oldest" ? 1 : -1;
  sort._id = 1;
  pipeline.push({ $sort: sort }, { $facet: {
    count: [{ $count: "total" }],
    rows: [{ $skip: (query.page - 1) * pageSize }, { $limit: pageSize }],
  } });
  const page = await progress.aggregate<{ count: { total: number }[]; rows: (Progress & { word: Canonical })[] }>(pipeline).next();
  return { total: page?.count[0]?.total ?? 0, page: query.page, words: page?.rows.map((row) => collected(row.word, row)) ?? [] };
}

export function timezone() {
  const name = process.env.APP_TIMEZONE || "Asia/Kolkata";
  return new Intl.DateTimeFormat("en", { timeZone: name }).resolvedOptions().timeZone;
}

export function localDay(at = Date.now(), zone = timezone()) {
  const parts = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: zone }).formatToParts(at);
  return ["year", "month", "day"].map((name) => parts.find((part) => part.type === name)?.value).join("-");
}

export async function account(ownerId: string): Promise<Omit<Account, "local">> {
  const { progress, words } = await ready();
  const zone = timezone();
  const now = Date.now();
  const [settings, collectedCount, learned, today, recent] = await Promise.all([
    getSettings(ownerId),
    progress.countDocuments({ ownerId, removedAt: null }),
    progress.countDocuments({ ownerId, removedAt: null, learned: true }),
    progress.countDocuments({ ownerId, firstSeenAt: { $gte: now - 27 * 60 * 60 * 1000 },
      $expr: { $eq: [{ $dateToString: { format: "%Y-%m-%d", date: { $toDate: "$firstSeenAt" }, timezone: zone } }, localDay(now, zone)] } }),
    progress.find({ ownerId, removedAt: null }).sort({ firstSeenAt: -1 }).limit(5).toArray(),
  ]);
  return { settings, counts: { collected: collectedCount, learned, today }, recent: await join(words, recent), timezone: zone, asOf: now };
}

export function dailyKey(settings: VocabSettings) {
  return JSON.stringify([localDay(), ...[settings.enabled, settings.difficulties, settings.styles].map((items) => [...items].sort())]);
}

export async function readDaily(ownerId: string, key: string): Promise<WordView | null> {
  const { settings } = await ready();
  const daily = (await settings.findOne({ ownerId, "daily.key": key }, { projection: { daily: 1 } }))?.daily;
  return daily ? viewWord(ownerId, daily.wordId) : null;
}

export async function storeDaily(ownerId: string, key: string, word: Word) {
  const { settings } = await ready();
  await recordCanonical(word);
  await settings.updateOne({ ownerId }, { $setOnInsert: { ...DEFAULT_SETTINGS, schemaVersion: 1 } }, { upsert: true })
    .catch((error: unknown) => { if (!duplicate(error)) throw error; });
  // One winner per date/settings combination, even across different server processes.
  await settings.updateOne({ ownerId, "daily.key": { $ne: key } }, {
    $set: { daily: { key, wordId: word.id, category: word.discoveryCategories[0] } },
  });
  return readDaily(ownerId, key);
}

export async function offlineLibrary(ownerId: string, limit: number) {
  const { words, progress } = await ready();
  const filter = { ownerId, removedAt: null };
  const [total, recent] = await Promise.all([
    progress.countDocuments(filter),
    progress.find(filter).sort({ firstSeenAt: -1, _id: -1 }).limit(limit).toArray(),
  ]);
  return { total, words: await join(words, recent) };
}

export async function* vocabExportWords(ownerId: string) {
  const { progress } = await ready();
  const cursor = progress.aggregate<{ word: Canonical }>([
    { $match: { ownerId, removedAt: null } },
    { $sort: { wordId: 1 } },
    { $lookup: { from: "vocab_words", localField: "wordId", foreignField: "_id", as: "word" } },
    { $unwind: "$word" },
    { $project: { word: 1 } },
  ]);
  try {
    for await (const { word } of cursor) yield unpack(word, word.categories ?? []);
  } finally {
    await cursor.close();
  }
}
