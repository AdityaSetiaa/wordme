import { providerEnabled, vocabularyDefaults } from "../../lib/environment";
import { randomUUID } from "node:crypto";
import { MongoServerError } from "mongodb";
import { database } from "../../lib/db";
import { isWordId, type WordView } from "../vocabulary/account-types";
import {
  isDifficulty, isDiscoveryCategory, isStyle, matchesSettings,
  type SourceRef, type VocabSettings, type Word, type WordEnrichment,
} from "../vocabulary/catalog";
import { categoryExclusions } from "../vocabulary/discovery";
import { classOf, lexiconEntry } from "../vocabulary/lexicon";
import { wordOutput } from "../vocabulary/word-policy";
import { sensitivity } from "../vocabulary/providers";
import { getSettings, recordSeen, seenIds, viewWord } from "../vocabulary/repository";
import { isSource, uuid, type ResearchInput, type ResearchRun, type ResearchSource } from "./contracts";

type Stored = Omit<ResearchRun, "savedIds"> & { ownerId: string; input: ResearchInput; startedAt: number; updatedAt: number };
const records = () => database().collection<Stored>("vocab_research_runs");
let initialized: Promise<unknown> | undefined;

async function ready() {
  const runs = records();
  initialized ??= Promise.all([
    runs.createIndex({ runId: 1 }, { unique: true }),
    runs.createIndex({ ownerId: 1, "input.requestId": 1 }, { unique: true }),
    runs.createIndex({ ownerId: 1, updatedAt: -1 }),
    runs.createIndex({ ownerId: 1, status: 1 }, { unique: true, partialFilterExpression: { status: "running" } }),
  ]).catch((error) => { initialized = undefined; throw error; });
  await initialized;
  return runs;
}

export function parseResearch(body: Record<string, unknown>): ResearchInput | null {
  const { prompt, sourceIds, difficulty, style, requestId } = body;
  const count = body.count === undefined ? vocabularyDefaults().wordsPerRun : body.count;
  if (!uuid(requestId) || typeof prompt !== "string" || prompt.trim().length < 2 || prompt.length > 1000 ||
      !Array.isArray(sourceIds) || sourceIds.length < 1 || sourceIds.length > 6 || !sourceIds.every(isSource) || sourceIds.every(source => source === "tatoeba") ||
      new Set(sourceIds).size !== sourceIds.length || typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > 15 ||
      (difficulty !== undefined && difficulty !== "mixed" && !isDifficulty(difficulty)) || (style !== undefined && !isStyle(style))) return null;
  return { requestId, prompt: prompt.trim(), sourceIds, difficulty, style, count };
}

export function researchOptions(path: "/v1/research" | "/v1/enrich") {
  const key = process.env.RESEARCH_API_SECRET;
  const endpoint = process.env.RESEARCH_API_URL;
  if (!key || key.length < 32 || !endpoint) return null;
  let url: URL;
  try { url = new URL(endpoint); } catch { return null; }
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (url.username || url.password || (url.protocol !== "https:" && !(local && url.protocol === "http:"))) return null;
  const budget = Number(process.env.RESEARCH_TIMEOUT_SECONDS) || 35;
  return { key, url: new URL(path, url), timeout: Math.max(5, Math.min(90, budget)) * 1000 + 3000 };
}

const sourceHosts: Record<ResearchSource, string[]> = {
  wordnet: ["en-word.net", "github.com"], dictionary: ["api.dictionaryapi.dev", "en.wiktionary.org"],
  wiktionary: ["en.wiktionary.org"], datamuse: ["www.datamuse.com", "api.datamuse.com"],
  kaikki: ["kaikki.org", "en.wiktionary.org"], tatoeba: ["tatoeba.org"],
};
const pos = new Set(["noun", "verb", "adjective", "adverb", "pronoun", "interjection", "preposition", "conjunction", "determiner", "article", "numeral"]);
function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function spellingSource(raw: unknown, allowed: ResearchSource[]): SourceRef | undefined {
  const item = object(raw);
  const { provider, url, retrievedAt } = item;
  if (!isSource(provider) || !allowed.includes(provider) || !providerEnabled(provider) ||
      typeof retrievedAt !== "number" || !Number.isSafeInteger(retrievedAt) || retrievedAt < 1) return;
  const href = typeof url === "string" && url ? url : vocabularyDefaults().requireSource
    ? "" : "https://" + sourceHosts[provider][0] + "/";
  try {
    const parsed = new URL(href);
    if (parsed.protocol !== "https:" || parsed.port || parsed.username || parsed.password ||
        !sourceHosts[provider].includes(parsed.hostname)) return;
  } catch { return; }
  return { provider, url: href, retrievedAt,
    license: typeof item.license === "string" ? item.license.slice(0, 64) : undefined,
    attribution: typeof item.attribution === "string" ? item.attribution.slice(0, 120) : undefined };
}

export function parseWord(raw: unknown, sources: ResearchSource[]): Word | null {
  const item = object(raw);
  const { id, word, senseId, definition, partOfSpeech } = item;
  const policy = vocabularyDefaults();
  if (!isWordId(id) || id !== word || typeof senseId !== "string" || !/^[0-9a-f]{24}$/.test(senseId) ||
      typeof definition !== "string" || definition.trim().length < (policy.requireDefinition ? 12 : 6) ||
      definition.length > 2500 || /<[^>]+>/.test(definition) ||
      typeof partOfSpeech !== "string" || !pos.has(partOfSpeech)) return null;
  const source = spellingSource(item.source, sources);
  if (!source || source.provider === "tatoeba") return null;
  const clean = (value: unknown, max: number) =>
    typeof value === "string" && value.length <= max && !/<[^>]+>/.test(value) ? value.trim() || undefined : undefined;
  const strings = (value: unknown) => Array.isArray(value) ? value.flatMap((term) => {
    const text = clean(term, 100);
    return text ? [text] : [];
  }).slice(0, 8) : [];
  const examples = Array.isArray(item.examples) ? item.examples.slice(0, policy.examples).flatMap((entry) => {
    const example = object(entry);
    const text = clean(example.text, 1000);
    const evidence = spellingSource(example.source, sources);
    return text && evidence ? [{ text, source: evidence }] : [];
  }) : [];
  const etymologySource = spellingSource(item.etymologySource, sources);
  const pronunciationSource = spellingSource(item.pronunciationSource, sources);
  const parsed: Word = {
    id, word, senseId, definition, partOfSpeech, source, examples,
    example: examples[0]?.text ?? (Array.isArray(item.examples) && item.examples.length ? undefined : clean(item.example, 1000)),
    etymology: etymologySource ? clean(item.etymology, 1500) : undefined,
    etymologySource,
    pronunciation: pronunciationSource ? clean(item.pronunciation, 120) : undefined,
    pronunciationSource,
    synonyms: strings(item.synonyms), antonyms: strings(item.antonyms), relatedWords: strings(item.relatedWords),
    discoveryCategories: Array.isArray(item.discoveryCategories) ? item.discoveryCategories.filter(isDiscoveryCategory).slice(0, 1) : [],
  };
  return wordOutput({ ...parsed, enrichment: parseEnrichment(item.enrichment, parsed) ?? undefined });
}

export function parseEnrichment(value: unknown, word: Word): WordEnrichment | null {
  const input = object(value);
  const { model, promptVersion, retrievedAt } = input;
  if (typeof model !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,119}$/.test(model) ||
      typeof promptVersion !== "string" || !/^wordme-v[0-9]+$/.test(promptVersion) ||
      typeof retrievedAt !== "number" || !Number.isSafeInteger(retrievedAt) || retrievedAt < 1) return null;
  const safe = (value: unknown) => typeof value === "string" && value.length >= 2 && value.length <= 450 &&
    !/<[^>]+>|https?:\/\//i.test(value) ? value : undefined;
  const nuances = Object.fromEntries(Object.entries(object(input.nuances)).flatMap(([term, explanation]) => {
    const text = safe(explanation);
    return text && word.synonyms.includes(term) ? [[term, text]] : [];
  }).slice(0, 3));
  const examples = word.example ? undefined : safe(input.example);
  const id = word.id;
  const forms = new Set([id, id + "s", id + "es", id + "ed", id + "ing"]);
  if (id.endsWith("e")) { forms.add(id + "d"); forms.add(id.slice(0, -1) + "ing"); }
  if (id.endsWith("y")) { forms.add(id.slice(0, -1) + "ies"); forms.add(id.slice(0, -1) + "ied"); }
  if (/[^aeiou][aeiou][^aeiou]$/.test(id)) { forms.add(id + id.at(-1) + "ed"); forms.add(id + id.at(-1) + "ing"); }
  const example = examples && /[.!?]$/.test(examples) &&
    examples.toLowerCase().match(/[a-z]+(?:-[a-z]+)*/g)?.some((term) => forms.has(term)) ? examples : undefined;
  const explanation = safe(input.explanation);
  const usage = safe(input.usage);
  const connotation = safe(input.connotation);
  return explanation || usage || connotation || example || Object.keys(nuances).length
    ? { model, promptVersion, retrievedAt, explanation, usage, connotation, example, nuances }
    : null;
}

function allowedWord(word: Word, settings: VocabSettings, blocked: Set<string>) {
  const entry = lexiconEntry(word.id);
  const classification = classOf(word.id);
  const flags = sensitivity({ id: word.id, definitions: [] });
  const category = word.discoveryCategories[0];
  if (!entry || !classification || !category || blocked.has(word.id) || !entry.categories.includes(category) ||
      !settings.enabled.includes(category) || !matchesSettings(classification, settings) ||
      ((entry.flags.vulgar || flags.vulgar) && !settings.enabled.some((category) => category === "vulgar" || category === "cuss")) ||
      (entry.flags.insult && !settings.enabled.includes("insult")) ||
      (entry.flags.sexual && !settings.enabled.includes("sexual"))) return null;
  return { ...word, ...classification, frequency: classification.frequency || undefined, categories: entry.categories };
}

function filterSettings(settings: VocabSettings, input: ResearchInput): VocabSettings {
  const configured = vocabularyDefaults().difficulty;
  const choice = input.difficulty ?? (configured !== "mixed" && settings.difficulties.includes(configured) ? configured : "mixed");
  return {
    enabled: settings.enabled,
    difficulties: settings.difficulties.filter((tier) => choice === "mixed" || choice === tier),
    styles: settings.styles.filter((style) => !input.style || input.style === style),
  };
}

async function present(run: Stored): Promise<ResearchRun> {
  const { runId, status, words, requestedCount, skipped, sourceErrors, ownerId, aiStatus, aiCalls } = run;
  const returned = words.length ? new Set(await seenIds(ownerId)) : new Set<string>();
  return { runId, status, words: words.map(wordOutput), requestedCount, skipped, sourceErrors, aiStatus, aiCalls, savedIds: words.filter(({ id }) => returned.has(id)).map(({ id }) => id) };
}

export class ResearchProblem extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

async function recover(ownerId: string) {
  const runs = await ready();
  const now = Date.now();
  await runs.updateMany({ ownerId, status: "running", startedAt: { $lt: now - 110_000 } },
    { $set: { status: "failed", updatedAt: now, skipped: [{ reason: "interrupted", count: 1 }] } });
  return runs;
}

export async function getRun(ownerId: string, runId: string) {
  const runs = await recover(ownerId);
  const run = await runs.findOne({ ownerId, runId });
  return run ? present(run) : null;
}

export async function researchWord(ownerId: string, runId: string, id: string): Promise<WordView | null> {
  const run = await (await ready()).findOne({ ownerId, runId, "words.id": id });
  const word = run?.words.find((item) => item.id === id);
  if (!word) return null;
  return { word: wordOutput(word), collected: (await viewWord(ownerId, id))?.collected ?? null };
}

export async function runResearch(ownerId: string, input: ResearchInput) {
  if (input.sourceIds.some((source) => !providerEnabled(source))) {
    throw new ResearchProblem(400, "A selected source is disabled. Choose from the available sources.");
  }
  const config = researchOptions("/v1/research");
  if (!config) throw new ResearchProblem(503, "Selected-source research is unavailable. Start and configure the research service.");
  const runs = await recover(ownerId);
  const existing = await runs.findOne({ ownerId, "input.requestId": input.requestId });
  if (existing) {
    if (JSON.stringify(existing.input) !== JSON.stringify(input)) throw new ResearchProblem(409, "This request ID is already in use.");
    return present(existing);
  }
  const settings = filterSettings(await getSettings(ownerId), input);
  if (!settings.enabled.length || !settings.difficulties.length || !settings.styles.length) {
    throw new ResearchProblem(400, "Enable a matching category, difficulty and style in Settings.");
  }
  const now = Date.now();
  const run: Stored = {
    runId: randomUUID(), ownerId, input, startedAt: now, updatedAt: now, status: "running",
    words: [], requestedCount: input.count, skipped: [], sourceErrors: [],
  };
  try {
    await runs.insertOne(run);
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      throw new ResearchProblem(409, "Another research run is already in progress.");
    }
    throw error;
  }

  try {
    const removedOnly = !vocabularyDefaults().skipDuplicates;
    const excluded = await seenIds(ownerId, removedOnly);
    const upstream = await fetch(config.url, {
      method: "POST", redirect: "error", cache: "no-store", headers: {
        "Content-Type": "application/json", "Authorization": "Bearer " + config.key,
      },
      body: JSON.stringify({
        runId: run.runId, prompt: input.prompt, sourceIds: input.sourceIds, count: input.count,
        difficulties: settings.difficulties, styles: settings.styles, enabledCategories: settings.enabled, excludedWordIds: excluded,
      }),
      signal: AbortSignal.timeout(config.timeout),
    });
    if (!upstream.ok) throw new Error("Research service unavailable");
    const raw = object(await upstream.json());
    if (raw.runId !== run.runId || raw.requestedCount !== input.count || !Array.isArray(raw.words) || raw.words.length > input.count ||
        !["completed", "partial", "failed"].includes(String(raw.status))) throw new Error("Invalid research response");
    const current = filterSettings(await getSettings(ownerId), input);
    const [blocked, latestSeen] = await Promise.all([categoryExclusions(current.enabled, !input.sourceIds.includes("datamuse")), seenIds(ownerId, removedOnly)]);
    const seen = new Set(latestSeen);
    const words: Word[] = [];
    for (const item of raw.words) {
      const parsed = parseWord(item, input.sourceIds);
      const accepted = parsed && allowedWord(parsed, current, blocked.ids);
      if (accepted && !seen.has(accepted.id)) {
        words.push(accepted);
        seen.add(accepted.id);
      }
    }
    const skipped = Array.isArray(raw.skipped) ? raw.skipped.slice(0, 16).flatMap((item) => {
      const { reason, count } = object(item);
      return typeof reason === "string" && /^[a-z-]{1,40}$/.test(reason) && typeof count === "number" && Number.isInteger(count) && count > 0
        ? [{ reason, count }] : [];
    }) : [];
    const sourceErrors = Array.isArray(raw.sourceErrors) ? raw.sourceErrors.slice(0, 6).flatMap((item) => {
      const { sourceId, code, retryable } = object(item);
      return isSource(sourceId) && input.sourceIds.includes(sourceId) && typeof code === "string" &&
        /^[a-z-]{1,40}$/.test(code) && typeof retryable === "boolean" ? [{ sourceId, code, retryable }] : [];
    }) : [];
    if (words.length < raw.words.length) skipped.push({ reason: "eligibility-changed", count: raw.words.length - words.length });
    const aiStatus = ["unavailable", "ready", "used", "quota", "misconfigured", "partial"].includes(String(raw.aiStatus))
      ? raw.aiStatus : undefined;
    const aiCalls = typeof raw.aiCalls === "number" && Number.isInteger(raw.aiCalls) && raw.aiCalls >= 0 && raw.aiCalls <= 4
      ? raw.aiCalls : undefined;
    Object.assign(run, { words, skipped, sourceErrors, aiStatus, aiCalls, status: words.length === input.count ? "completed"
      : !words.length && raw.status === "failed" ? "failed" : "partial", updatedAt: Date.now() });
  } catch {
    run.status = "failed";
    run.updatedAt = Date.now();
    run.skipped = [{ reason: "service-unavailable", count: 1 }];
  }
  const stored = await runs.updateOne({ runId: run.runId, ownerId, status: "running" }, { $set: {
    status: run.status, words: run.words, skipped: run.skipped, sourceErrors: run.sourceErrors,
    aiStatus: run.aiStatus, aiCalls: run.aiCalls, updatedAt: run.updatedAt,
  } });
  if (!stored.matchedCount) throw new ResearchProblem(409, "This research run was interrupted or cleared.");
  return present(run);
}

export async function saveResearch(ownerId: string, runId: string, ids?: string[]) {
  const run = await (await ready()).findOne({ ownerId, runId });
  if (!run) throw new ResearchProblem(404, "Research run unavailable.");
  const settings = filterSettings(await getSettings(ownerId), run.input);
  const blocked = await categoryExclusions(settings.enabled, !run.input.sourceIds.includes("datamuse"));
  const selected = ids ? run.words.filter((word) => ids.includes(word.id)) : run.words;
  const saved: string[] = [];
  for (const item of selected) {
    const word = providerEnabled(item.source.provider as ResearchSource) ? allowedWord(item, settings, blocked.ids) : null;
    if (word && await recordSeen(ownerId, word)) saved.push(word.id);
  }
  return { saved, run: await present(run) };
}
