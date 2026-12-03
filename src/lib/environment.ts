import { isDifficulty } from "../features/vocabulary/catalog";
import { SOURCES, type ResearchSource } from "../features/research/contracts";

export const providerFlags: Record<ResearchSource, string> = {
  dictionary: "ENABLE_FREE_DICTIONARY", wiktionary: "ENABLE_WIKTIONARY", wordnet: "ENABLE_WORDNET",
  datamuse: "ENABLE_DATAMUSE", kaikki: "ENABLE_KAIKKI", tatoeba: "ENABLE_TATOEBA",
};

export function envFlag(name: string, fallback = true) {
  const value = process.env[name]?.trim().toLowerCase();
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  return value ? false : fallback;
}

export function providerEnabled(source: ResearchSource) {
  return envFlag(providerFlags[source], source !== "kaikki" && source !== "tatoeba");
}

export function envNumber(name: string, fallback: number, min: number, max: number, integer = true) {
  const raw = process.env[name]?.trim();
  const value = raw ? Number(raw) : NaN;
  return Number.isFinite(value) && (!integer || Number.isInteger(value)) && value >= min && value <= max ? value : fallback;
}

export const vocabularyDefaults = () => {
  const difficulty = process.env.VOCAB_DIFFICULTY?.trim().toLowerCase();
  return {
    sources: SOURCES.filter(providerEnabled),
    difficulty: isDifficulty(difficulty) ? difficulty : "mixed" as const,
    wordsPerRun: envNumber("VOCAB_WORDS_PER_RUN", 5, 1, 15),
    examples: envNumber("VOCAB_EXAMPLES_PER_WORD", 3, 1, 3),
    pronunciation: envFlag("VOCAB_INCLUDE_PRONUNCIATION"),
    simplified: envFlag("VOCAB_INCLUDE_SIMPLIFIED_MEANING"),
    synonyms: envFlag("VOCAB_INCLUDE_SYNONYMS"),
    antonyms: envFlag("VOCAB_INCLUDE_ANTONYMS"),
    etymology: process.env.VOCAB_INCLUDE_ETYMOLOGY?.trim()
      ? envFlag("VOCAB_INCLUDE_ETYMOLOGY") : envFlag("VOCAB_INCLUDE_ETYMology"),
    context: envFlag("VOCAB_INCLUDE_CONTEXT"),
    connotation: envFlag("VOCAB_INCLUDE_CONNOTATION"),
    related: envFlag("VOCAB_INCLUDE_RELATED_WORDS"),
    skipDuplicates: envFlag("VOCAB_SKIP_DUPLICATES"),
    requireDefinition: envFlag("VOCAB_REQUIRE_VERIFIED_DEFINITION"),
    requireSource: envFlag("VOCAB_REQUIRE_SOURCE_URL"),
    aiExamples: envFlag("VOCAB_ALLOW_AI_EXAMPLES"),
  };
};

export function allowedDomain(host: string) {
  const raw = process.env.SCRAPE_ALLOWED_DOMAINS?.trim();
  return !raw || raw.split(/[\s,]+/).some((name) => name.toLowerCase() === host);
}

export const scrapeLimits = () => ({
  timeoutMs: envNumber("SCRAPE_TIMEOUT_SECONDS", 30, 1, 90, false) * 1000,
  delayMs: envNumber("SCRAPE_REQUEST_DELAY_SECONDS", 0, 0, 30, false) * 1000,
  retries: envNumber("SCRAPE_MAX_RETRIES", 1, 0, 3),
  concurrent: envNumber("SCRAPE_MAX_CONCURRENT_REQUESTS", 2, 1, 8),
});

export function sourceUrl(raw: string, host: string) {
  try {
    const url = new URL(raw);
    if (url.protocol === "https:" && url.hostname === host && !url.port && !url.username && !url.password &&
        !url.search && !url.hash) return url;
  } catch {}
  return null;
}

export const wordnetHomepage = () => sourceUrl(process.env.WORDNET_URL || "https://en-word.net/", "en-word.net")?.href
  ?? "https://en-word.net/";
export const wiktionaryHomepage = () => sourceUrl(process.env.WIKTIONARY_URL || "https://en.wiktionary.org/", "en.wiktionary.org");
export const dictionaryEndpoint = () => sourceUrl(
  process.env.FREE_DICTIONARY_API_URL?.trim() || process.env.FREE_DICTIONARY_API?.trim() ||
  "https://api.dictionaryapi.dev/api/v2/entries/en/", "api.dictionaryapi.dev",
);
export const datamuseEndpoint = () => sourceUrl(process.env.DATAMUSE_API_URL || "https://api.datamuse.com/words", "api.datamuse.com");
export const datamuseKey = () => process.env.DATAMUSE_API_KEY?.trim() || process.env.DATAMUSE_API?.trim();

export function datasetLinks() {
  const links = [
    { source: "wordnet", label: "Open English WordNet downloads", key: "WORDNET_DOWNLOAD_URL", url: "https://en-word.net/downloads", host: "en-word.net" },
    { source: "kaikki", label: "Kaikki word index", key: "KAIKKI_WORDS_URL", url: "https://kaikki.org/dictionary/English/words/index.html", host: "kaikki.org" },
    { source: "tatoeba", label: "Tatoeba downloads", key: "TATOEBA_DOWNLOAD_URL", url: "https://tatoeba.org/en/downloads", host: "tatoeba.org" },
  ] as const;
  return links.flatMap(({ source, label, key, url, host }) => {
    const href = sourceUrl(process.env[key]?.trim() || url, host)?.href;
    return providerEnabled(source) && href ? [{ label, href }] : [];
  });
}
