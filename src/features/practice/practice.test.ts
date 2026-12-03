import { expect, test } from "bun:test";
import { localDay } from "../vocabulary/repository";
import { initialCard, scheduleReview } from "./scheduler";
import { makeQuestion, sentenceQuestion } from "./questions";
import type { Word } from "../vocabulary/catalog";

const word: Word = {
  id: "carry", word: "carry", partOfSpeech: "verb", senseId: "a", definition: "Hold and move someone or something.",
  example: "She carried the book home.", tier: "easy", discoveryCategories: ["general"], synonyms: ["transport"], antonyms: [],
  source: { provider: "wordnet", retrievedAt: 1, url: "https://en-word.net/" },
};

test("FSRS schedules deterministically at a fixed UTC clock and separates recall ratings", () => {
  const at = Date.parse("2026-12-02T18:29:59Z");
  const initial = initialCard(at);
  const again = scheduleReview(initial, "again", at);
  const easy = scheduleReview(initial, "easy", at);
  expect(easy.due).toBeGreaterThan(again.due);
  expect(scheduleReview(initial, "easy", at)).toEqual(easy);
  expect(easy.last_review).toBe(at);
  expect(initial.reps).toBe(0);
  expect(localDay(at, "Asia/Kolkata")).toBe("2026-12-02");
  expect(localDay(at + 1_000, "Asia/Kolkata")).toBe("2026-12-03");
});

test("exercise generation blanks one exact inflection, keeps one correct choice and skips unsupported modes", () => {
  expect(sentenceQuestion(word.example!, word.id)).toEqual({ prompt: "She ____ the book home.", answer: "carried" });
  expect(sentenceQuestion("She will carry it if he carried the rest.", "carry")).toBeNull();
  expect(sentenceQuestion("the book to carry", "carry")).toBeNull();
  const choices = [
    { ...word, id: "sleep", word: "sleep", definition: "Rest unconscious until waking.", synonyms: ["doze"] },
    { ...word, id: "write", word: "write", definition: "Mark letters or other signs on a surface.", synonyms: [] },
    { ...word, id: "transport", word: "transport", definition: "Convey something between places.", synonyms: ["carry"] },
  ];
  const question = makeQuestion("synonyms", word, choices, () => 0.5)!;
  expect(question.view.options?.map((item) => item.text).sort()).toEqual(["sleep", "transport", "write"]);
  expect(question.view.options?.find((item) => item.id === question.answer)?.text).toBe("transport");
  expect(makeQuestion("synonyms", { ...word, synonyms: [] }, choices)).toBeNull();
  expect(makeQuestion("meanings", word, choices.slice(0, 1))).toBeNull();
});
