import { randomUUID } from "node:crypto";
import { normalizeWord, type Word } from "../vocabulary/catalog";
import type { PracticeMode, QuestionView } from "./contracts";

export function shuffled<T>(items: T[], rng = Math.random): T[] {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function spellings(word: string) {
  const forms = new Set([word, word + "s", word + "es", word + "ed", word + "ing"]);
  if (word.endsWith("e")) { forms.add(word + "d"); forms.add(word.slice(0, -1) + "ing"); }
  if (/[^aeiou]y$/.test(word)) { forms.add(word.slice(0, -1) + "ies"); forms.add(word.slice(0, -1) + "ied"); }
  if (/[^aeiou][aeiou][^aeiouwxy]$/.test(word)) { forms.add(word + word.at(-1) + "ed"); forms.add(word + word.at(-1) + "ing"); }
  return forms;
}

export function sentenceQuestion(text: string, word: string) {
  const tokens = [...text.matchAll(/[a-z]+(?:-[a-z]+)*/gi)];
  const forms = spellings(word);
  const matching = tokens.filter((match) => forms.has(normalizeWord(match[0])));
  if (tokens.length < 4 || matching.length !== 1 || !/[.!?]["”']?$/.test(text.trim())) return null;
  const [{ 0: answer, index }] = matching;
  return { prompt: text.slice(0, index) + "____" + text.slice(index + answer.length), answer };
}

type Question = { view: QuestionView; answer?: string; answerLabel?: string; explanation: string };

export function makeQuestion(mode: PracticeMode, word: Word, choices: Word[], rng = Math.random): Question | null {
  const id = randomUUID();
  const base = { id, prompt: word.word, pos: word.partOfSpeech, pronunciation: word.pronunciation };
  const example = word.example ?? word.enrichment?.example;
  const exampleGenerated = !word.example && !!word.enrichment?.example;
  if (mode === "flashcards") {
    return { view: { ...base, definition: word.definition, example, exampleGenerated }, explanation: word.definition };
  }
  if (mode === "sentences") {
    const completion = example && sentenceQuestion(example, word.id);
    return completion ? { view: { id, prompt: completion.prompt, exampleGenerated }, answer: normalizeWord(completion.answer),
      answerLabel: completion.answer, explanation: example + " " + word.definition } : null;
  }

  const equivalents = new Set([word.id, ...word.synonyms.map(normalizeWord)]);
  const distractors = shuffled(choices, rng).filter((other) => {
    const related = other.synonyms.some((term) => equivalents.has(normalizeWord(term)));
    const definition = normalizeWord(other.definition);
    const target = normalizeWord(word.definition);
    return !equivalents.has(other.id) && !related && other.partOfSpeech === word.partOfSpeech &&
      (!word.tier || !other.tier || word.tier === other.tier) &&
      definition !== target && !definition.includes(target) && !target.includes(definition);
  });
  const good = mode === "meanings" ? word.definition : word.synonyms.find((synonym) => normalizeWord(synonym) !== word.id);
  if (!good) return null;

  const otherText = [...new Set(distractors.map((other) => mode === "meanings" ? other.definition : other.word))];
  if (otherText.length < 2) return null;
  const values = shuffled([good, ...otherText.slice(0, 3)], rng);
  const options = values.map((text, index) => ({ id: String(index), text }));
  return { view: { ...base, options }, answer: options.find((item) => item.text === good)!.id,
    answerLabel: good, explanation: word.definition };
}
