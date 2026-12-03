import { wordOutput } from "../vocabulary/word-policy";
import { createHash, randomUUID } from "node:crypto";
import { MongoServerError } from "mongodb";
import { database } from "../../lib/db";
import { vocabExportWords } from "../vocabulary/repository";
import { CATEGORY_INFO, DIFFICULTY_INFO, RARITY_INFO, STYLE_INFO, type Word } from "../vocabulary/catalog";
import { columns, type ExportResult, type ExportScope, type Row, type SheetsPayload } from "./contracts";
import { sendToSheets, sheetsConfig, type SheetSuccess } from "./sheets";

type Job = { _id: string; ownerId: string; scope: ExportScope; staged: boolean; createdAt: number; lockedUntil: number; lease?: string };
type Batch = {
  _id: string; ownerId: string; jobId: string; sequence: number; payload: SheetsPayload; result?: SheetSuccess;
};
const projects = () => database().collection<Job>("vocab_exports");
const batches = () => database().collection<Batch>("vocab_export_batches");

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const spreadsheetText = (input: string) => input.replace(/\u0000/g, "").trim();

export function toRow(input: Word): Row {
  const word = wordOutput(input);
  const ai = word.enrichment;
  const urls = [word.source, word.audioSource, word.pronunciationSource, word.relationsSource,
    word.etymologySource, ...word.examples?.map((example) => example.source) ?? [],
    ...word.otherSenses?.map((sense) => sense.source) ?? []].filter((source) => source !== undefined);
  const lastUpdated = Math.max(word.source.retrievedAt, ai?.retrievedAt ?? 0, ...urls.map((source) => source.retrievedAt));
  const senses = JSON.stringify({ primary: word.senseId, alternates: word.otherSenses ?? [], enrichment: ai });
  if (senses.length > 40_000) throw new Error("A word has more sense data than the spreadsheet can accept.");
  return {
    "Word ID": word.id,
    Word: word.word, "Part of Speech": word.partOfSpeech ?? "", IPA: word.pronunciation ?? "", Meaning: spreadsheetText(word.definition),
    "Simple Meaning": ai?.explanation ?? "", "Usage Context": ai?.usage ?? "",
    "Example 1": word.example ?? ai?.example ?? "", "Example 2": word.examples?.[1]?.text ?? "", "Example 3": word.examples?.[2]?.text ?? "",
    Synonyms: word.synonyms.join(", "), Antonyms: word.antonyms.join(", "), "Related Words": word.relatedWords?.join(", ") ?? "",
    Connotation: ai?.connotation ?? "", Etymology: word.etymology ?? "",
    Categories: (word.categories ?? word.discoveryCategories).map((category) => CATEGORY_INFO[category].label).join(", "),
    Styles: word.styles?.map((style) => STYLE_INFO[style].label).join(", ") ?? "",
    Difficulty: word.tier ? DIFFICULTY_INFO[word.tier].label : "",
    CEFR: word.level ? `${word.cefrSource === "words-cefr" ? "≈" : ""}${word.level}` : "",
    Rarity: word.rarity ? RARITY_INFO[word.rarity].label : "",
    "Source URLs": [...new Set(urls.map((source) => source.url))].join("\n"),
    Attribution: [...new Set(urls.map((source) => [source.provider, source.attribution, source.license].filter(Boolean).join(" · ")))].join("\n"),
    "Example Provenance": word.examples?.length ? word.examples.map(({ source }) =>
      [source.provider, source.attribution, source.license, source.url].filter(Boolean).join(" · ")).join("\n") : word.example ? word.source.provider : ai?.example ? `AI-generated · ${ai.model} · ${ai.promptVersion}` : "",
    "Last Updated": new Date(lastUpdated).toISOString(), "Senses JSON": senses,
  };
}

async function stage(job: Job) {
  const collection = batches();
  await collection.deleteMany({ ownerId: job.ownerId, jobId: job._id });
  const snapshot = job.scope.kind === "research" ? await database().collection("vocab_research_runs").findOne({
    ownerId: job.ownerId, runId: job.scope.runId, status: { $in: ["completed", "partial", "failed"] },
  }) : undefined;
  if (job.scope.kind === "research" && !snapshot) throw new Error("This research run is unavailable for export.");
  const words = snapshot ? snapshot.words as Word[] : vocabExportWords(job.ownerId);
  let sequence = 0;
  let pending: Row[] = [];
  let characters = 0;
  async function flush() {
    const id = hash(`${job._id}:${sequence}`);
    await collection.insertOne({ _id: id, ownerId: job.ownerId, jobId: job._id, sequence, payload: {
      action: snapshot ? "exportResearchRun" : "upsertVocabulary", schemaVersion: 1, exportId: id, columns,
      records: pending,
      runId: job.scope.kind === "research" ? job.scope.runId : undefined,
      runDate: snapshot ? new Date(snapshot.startedAt).toISOString().slice(0, 10).replaceAll("-", "") : undefined,
    } });
    pending = [];
    characters = 0;
    sequence++;
  }

  for await (const word of words) {
    const row = toRow(word);
    const size = JSON.stringify(row).length;
    if (pending.length && (pending.length >= 100 || (!snapshot && characters + size > 500_000))) await flush();
    pending.push(row);
    characters += size;
  }
  if (pending.length || !sequence) await flush();
  await projects().updateOne({ _id: job._id, ownerId: job.ownerId, lease: job.lease }, { $set: { staged: true } });
}

async function status(job: Job, message?: string): Promise<ExportResult> {
  const results = await batches().find({ ownerId: job.ownerId, jobId: job._id }, {
    projection: { result: 1 }, sort: { sequence: 1 },
  }).toArray();
  const completed = results.flatMap((batch) => batch.result ? [batch.result] : []);
  return { status: message ? "failed" : results.length && results.length === completed.length ? "complete" : "pending",
    completedBatches: completed.length, batches: results.length,
    inserted: completed.reduce((sum, batch) => sum + batch.inserted, 0),
    updated: completed.reduce((sum, batch) => sum + batch.updated, 0),
    url: completed.at(-1)?.url, message };
}

export async function runExport(ownerId: string, requestId: string, scope: ExportScope): Promise<ExportResult> {
  const config = sheetsConfig();
  if (!config) throw new Error("Google Sheets export is unavailable. Configure the Apps Script deployment.");
  const jobs = projects();
  const _id = hash(ownerId + ":" + requestId);
  const filter = { _id, ownerId };
  try {
    await jobs.updateOne(filter, { $setOnInsert: { scope, staged: false, createdAt: Date.now(), lockedUntil: 0 } }, { upsert: true });
  } catch (error) {
    if (!(error instanceof MongoServerError && error.code === 11000)) throw error;
  }
  const original = await jobs.findOne(filter);
  if (!original || JSON.stringify(original.scope) !== JSON.stringify(scope)) throw new Error("This export reference is already in use.");
  const now = Date.now();
  const lease = randomUUID();
  const job = await jobs.findOneAndUpdate({ ...filter, lockedUntil: { $lte: now } }, {
    $set: { lockedUntil: now + 45_000, lease },
  }, { returnDocument: "after" });
  if (!job) return status(original);

  let failure: string | undefined;
  try {
    if (!job.staged) await stage(job);
    const next = await batches().findOne({ ownerId, jobId: _id, result: { $exists: false } }, { sort: { sequence: 1 } });
    if (next) {
      const result = await sendToSheets(config, next.payload);
      await batches().updateOne({ _id: next._id, ownerId }, { $set: { result } });
    }
  } catch (error) {
    failure = error instanceof Error && !error.name.startsWith("Mongo") ? error.message : "Couldn’t finish exporting this batch.";
  } finally {
    await jobs.updateOne({ ...filter, lease }, { $set: { lockedUntil: 0 }, $unset: { lease: "" } });
  }
  return status(job, failure);
}
