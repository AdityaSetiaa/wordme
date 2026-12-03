import type { ResearchSource } from "../research/contracts";
import type { WordDifficulty } from "./catalog";
import type { CollectedWord, DiscoveryCategory, VocabSettings, Word } from "./catalog";

export const libraryFilters = ["all", "bookmarked", "learned", "learning", "removed"] as const;
export const librarySorts = ["newest", "alphabetical", "oldest"] as const;
export type LibraryFilter = (typeof libraryFilters)[number];
export type LibrarySort = (typeof librarySorts)[number];
export const pageSize = 30;
export type LibraryQuery = { q: string; filter: LibraryFilter; category?: DiscoveryCategory; sort: LibrarySort; page: number };
export type LibraryResult = { words: CollectedWord[]; total: number; page: number };
export type WordView = { word: Word; collected: CollectedWord | null };
export type Account = {
  settings: VocabSettings;
  counts: { collected: number; learned: number; today: number };
  recent: CollectedWord[];
  timezone: string;
  asOf: number;
  local: boolean;
  defaults?: { sources: ResearchSource[]; wordsPerRun: number; difficulty: WordDifficulty | "mixed"; datasetLinks?: { label: string; href: string }[] };
};

export function isWordId(id: unknown): id is string {
  return typeof id === "string" && id.length <= 100 && /^[a-z]+(?:-[a-z]+)*$/.test(id);
}
