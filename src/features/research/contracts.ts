import type { Word, WordDifficulty, WordStyle } from "../vocabulary/catalog";

export const SOURCES = ["wordnet", "dictionary", "wiktionary", "datamuse", "kaikki", "tatoeba"] as const;
export type ResearchSource = (typeof SOURCES)[number];
export const sourceLabels: Record<ResearchSource, string> = {
  wordnet: "Open English WordNet", dictionary: "Free Dictionary API",
  wiktionary: "English Wiktionary", datamuse: "Datamuse", kaikki: "Kaikki (local data)", tatoeba: "Tatoeba examples (local data)",
};

export type ResearchInput = {
  requestId: string; prompt: string; sourceIds: ResearchSource[];
  count: number; difficulty?: WordDifficulty | "mixed"; style?: WordStyle;
};

export type ResearchRun = {
  runId: string;
  status: "running" | "completed" | "partial" | "failed";
  words: Word[];
  requestedCount: number;
  skipped: { reason: string; count: number }[];
  sourceErrors: { sourceId: ResearchSource; code: string; retryable: boolean }[];
  savedIds: string[];
  aiStatus?: "unavailable" | "ready" | "used" | "quota" | "misconfigured" | "partial";
  aiCalls?: number;
};

export const uuid = (value: unknown): value is string => typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export function isSource(value: unknown): value is ResearchSource {
  return SOURCES.includes(value as ResearchSource);
}
