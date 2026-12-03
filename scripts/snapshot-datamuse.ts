// Capture only normalized lexicon IDs. Definitions, examples and IPA still come from runtime providers.
import { writeFile } from "node:fs/promises";
import { DISCOVERY_CATEGORIES } from "../src/features/vocabulary/catalog";
import { lexiconEntry } from "../src/features/vocabulary/lexicon";
import { datamuseCandidates } from "../src/features/vocabulary/providers";
import seeds from "../src/features/vocabulary/data/category-seeds.json";

const categories: Record<string, string[]> = {};
for (const category of DISCOVERY_CATEGORIES) {
  const candidates = await datamuseCandidates(category, 12_000);
  categories[category] = candidates.map(({ id }) => id).filter((id) => lexiconEntry(id)).sort();
  console.log(category, categories[category].length);
}
await writeFile(new URL("../src/features/vocabulary/data/datamuse-membership.json", import.meta.url),
  JSON.stringify({ version: 1, capturedAt: new Date().toISOString(), seeds, categories }, null, 2) + "\n");
