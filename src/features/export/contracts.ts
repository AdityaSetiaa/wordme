export const columns = [
  "Word ID", "Word", "Part of Speech", "IPA", "Meaning", "Simple Meaning", "Usage Context",
  "Example 1", "Example 2", "Example 3", "Synonyms", "Antonyms", "Related Words", "Connotation",
  "Etymology", "Categories", "Styles", "Difficulty", "CEFR", "Rarity", "Source URLs", "Attribution",
  "Example Provenance", "Last Updated", "Senses JSON",
] as const;

export type Row = Record<(typeof columns)[number], string>;
export type ExportScope = { kind: "library" } | { kind: "research"; runId: string };
export type ExportResult = {
  status: "pending" | "failed" | "complete";
  completedBatches: number; batches: number; inserted: number; updated: number;
  url?: string; message?: string;
};
export type SheetsPayload = {
  action: "upsertVocabulary" | "exportResearchRun";
  exportId: string;
  schemaVersion: 1;
  columns: typeof columns;
  records: Row[];
  runId?: string;
  runDate?: string;
};
