import { wordOutput } from "./word-policy";
import { providerEnabled, scrapeLimits } from "../../lib/environment";
import {
  DISCOVERY_CATEGORIES, isDifficulty, isDiscoveryCategory, isStyle, matchesSettings,
  type DiscoveryCategory, type DiscoveryMode, type NextWord, type VocabSettings, type Word,
  type WordDifficulty, type WordStyle,
} from "./catalog";
import snapshot from "./data/datamuse-membership.json";
import seeds from "./data/category-seeds.json";
import { categoryWords, classOf, lexiconEntry } from "./lexicon";
import { datamuseCandidates, enrichWord, lookupWord, sensitivity, type Candidate } from "./providers";

export type DiscoveryRequest = {
  mode: DiscoveryMode;
  settings: VocabSettings;
  difficulty?: WordDifficulty;
  style?: WordStyle;
  seen: string[];
};

export function parseDiscoveryRequest(input: unknown): DiscoveryRequest | null {
  if (typeof input !== "object" || input === null) return null;
  const { mode, settings, difficulty, style, seen } = input as Partial<DiscoveryRequest>;
  if ((mode !== "random" && !isDiscoveryCategory(mode)) ||
      !Array.isArray(settings?.enabled) || !settings.enabled.every(isDiscoveryCategory) ||
      !Array.isArray(settings.difficulties) || !settings.difficulties.every(isDifficulty) ||
      !Array.isArray(settings.styles) || !settings.styles.every(isStyle) ||
      (difficulty !== undefined && !isDifficulty(difficulty)) ||
      (style !== undefined && !isStyle(style)) ||
      !Array.isArray(seen) || seen.length > 53_000 ||
      seen.some((id) => typeof id !== "string" || !/^[a-z]{1,100}(?:-[a-z]{1,100})*$/.test(id) || id.length > 100) ||
      settings.enabled.length > 10 || settings.difficulties.length > 7 || settings.styles.length > 6) return null;
  return { mode, settings, difficulty, style, seen };
}

const MINUTE = 60_000;
function cache<K, V>(capacity: number, ttl: number) {
  const values = new Map<K, { value: V; expires: number }>();
  return {
    get(key: K) {
      const hit = values.get(key);
      if (hit && hit.expires > Date.now()) return hit.value;
      values.delete(key);
    },
    set(key: K, value: V) {
      values.delete(key);
      values.set(key, { value, expires: Date.now() + ttl });
      if (values.size > capacity) values.delete(values.keys().next().value!);
    },
  };
}

const pools = cache<DiscoveryCategory, Candidate[]>(10, 60 * MINUTE);
const pendingPools = new Map<DiscoveryCategory, Promise<Candidate[]>>();
const missing = cache<string, true>(800, 30 * MINUTE);
const resolved = cache<string, Word>(800, 30 * MINUTE);
const POS: Record<string, string> = { n: "noun", v: "verb", a: "adjective", s: "adjective", r: "adverb" };

function localCandidates(category: DiscoveryCategory): Candidate[] {
  return categoryWords(category).map((id) => ({ id, pos: POS[lexiconEntry(id)!.pos[0]], definitions: [] }));
}

// A complete copy of the same seed-query memberships supports local discovery during provider outages.
function snapshotPool(category: DiscoveryCategory): Candidate[] | undefined {
  const ids = snapshot.categories[category];
  if (snapshot.version !== 1 || JSON.stringify(snapshot.seeds[category]) !== JSON.stringify(seeds[category]) ||
      !Array.isArray(ids) || ids.some((id) => !lexiconEntry(id))) return;
  return combine(category, ids.map((id) => ({ id, pos: POS[lexiconEntry(id)!.pos[0]], definitions: [] })));
}

function combine(category: DiscoveryCategory, found: Candidate[]): Candidate[] {
  const ids = new Set(found.map(({ id }) => id));
  return [...found, ...localCandidates(category).filter(({ id }) => !ids.has(id))];
}

function candidates(category: DiscoveryCategory): Promise<Candidate[]> {
  if (!providerEnabled("datamuse")) return Promise.resolve(snapshotPool(category) ?? localCandidates(category));
  const hit = pools.get(category);
  if (hit) return Promise.resolve(hit);
  const pending = pendingPools.get(category);
  if (pending) return pending;
  const load = datamuseCandidates(category).then((found) => {
    const combined = combine(category, found);
    pools.set(category, combined);
    return combined;
  }).finally(() => pendingPools.delete(category));
  pendingPools.set(category, load);
  return load;
}

export async function categoryExclusions(enabled: DiscoveryCategory[], bundledOnly = false) {
  const disabled = DISCOVERY_CATEGORIES.filter((category) => category !== "general" && !enabled.includes(category));
  let usedSnapshot = false;
  const pools = await Promise.all(disabled.map(async (category) => {
    if (!bundledOnly && !scrapeLimits().delayMs && providerEnabled("datamuse")) {
      try { return await candidates(category); } catch {}
    }
    const local = snapshotPool(category);
    if (!local) throw new Error("Disabled category unavailable");
    usedSnapshot = true;
    return local;
  }));
  return { ids: new Set(pools.flat().map(({ id }) => id)), usedSnapshot };
}

function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export async function discover({ mode, settings, seen, difficulty, style }: DiscoveryRequest): Promise<NextWord> {
  const { enabled } = settings;
  const order = mode === "random" ? shuffle(enabled) : enabled.includes(mode) ? [mode] : [];
  const difficulties = settings.difficulties.filter((value) => !difficulty || value === difficulty);
  const styles = settings.styles.filter((value) => !style || value === style);
  if (!order.length) return { status: "no-categories" };
  if (!difficulties.length) return { status: "no-levels" };
  if (!styles.length) return { status: "no-styles" };

  const selected = Promise.allSettled(order.map((category) => mode === "random" && scrapeLimits().delayMs
    ? Promise.resolve(snapshotPool(category) ?? localCandidates(category)) : candidates(category)));
  let excluded: Set<string>;
  let usedSnapshot = false;
  try {
    const blocked = await categoryExclusions(enabled);
    usedSnapshot = blocked.usedSnapshot;
    excluded = new Set([...seen, ...blocked.ids]);
  } catch {
    return { status: "error" };
  }

  let fallback: Word | undefined;
  let failed = usedSnapshot;
  let budget = 6;
  const attempted = new Set<string>();
  const pools = await selected;

  for (const [index, category] of order.entries()) {
    const pool = pools[index];
    if (pool.status === "rejected") failed = true;
    const fresh = shuffle((pool.status === "fulfilled" ? pool.value : snapshotPool(category) ?? localCandidates(category)).filter((candidate) => {
      const { id } = candidate;
      if (excluded.has(id) || attempted.has(id)) return false;
      const entry = lexiconEntry(id);
      const classification = classOf(id);
      if (!entry || !classification || !matchesSettings(classification, { difficulties, styles })) return false;
      const labels = sensitivity(candidate);
      if (entry.flags.sexual && !enabled.includes("sexual")) return false;
      if ((entry.flags.insult || labels.insulting) && !enabled.includes("insult")) return false;
      return !(entry.flags.vulgar || labels.vulgar) || enabled.includes("vulgar") || enabled.includes("cuss");
    }));

    for (let i = 0; i < fresh.length; i += 2) {
      const batch = fresh.slice(i, i + 2);
      if (!budget) {
        failed = true;
        break;
      }
      budget -= batch.length;
      const pending = batch.map(async (candidate) => {
        const { id } = candidate;
        attempted.add(id);
        // Different pools may intend a different POS or carry different Datamuse metadata.
        const key = JSON.stringify([id, candidate.pos, candidate.pronunciation, candidate.definitions]);
        if (missing.get(key)) return "missing";
        const word = resolved.get(key) ?? await lookupWord(candidate, category);
        if (word === "failed") failed = true;
        else if (word === "missing") missing.set(key, true);
        else if (word.source.provider !== "wordnet" || word.example) resolved.set(key, word);
        return word;
      });
      const first = await Promise.any(pending.map(async (result) => {
        const word = await result;
        if (typeof word === "object" && word.example) return word;
        throw new Error("No example");
      })).catch(() => undefined);
      if (first) return verified(first, category);
      for (const result of await Promise.all(pending)) {
        if (!fallback && typeof result === "object") fallback = { ...result, discoveryCategories: [category] };
      }
    }
  }
  return fallback ? verified(fallback, fallback.discoveryCategories[0]) : { status: failed ? "error" : "exhausted" };
}

async function verified(word: Word, category: DiscoveryCategory): Promise<NextWord> {
  const enriched = wordOutput(await enrichWord(word));
  const classification = classOf(word.id);
  return { status: "ok", word: {
    ...enriched, ...classification, frequency: classification?.frequency || undefined,
    categories: lexiconEntry(word.id)?.categories, discoveryCategories: [category],
  } };
}
