"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { ReadError, refreshVocabulary, requestJson, useRead } from "@/src/components/api";
import { ExportButton } from "@/src/components/export-button";
import { SourceLink } from "@/src/components/word";
import { SOURCES, sourceLabels, uuid, type ResearchRun, type ResearchSource } from "@/src/features/research/contracts";
import type { Account } from "@/src/features/vocabulary/account-types";
import { DIFFICULTY_INFO, STYLE_INFO } from "@/src/features/vocabulary/catalog";

const suggestions = ["Words for subtle sadness", "Poetic words for longing", "Words that convey quiet confidence"];
const reasons: Record<string, string> = {
  "already-seen": "Already in your history", filters: "Excluded by your filters",
  unclassified: "Missing classification evidence", "no-verified-definition": "No usable definition from the chosen sources",
  "too-few-candidates": "Too few candidates", deadline: "Time limit reached", interrupted: "The request was interrupted",
  "service-unavailable": "The research service couldn’t complete the request",
  "eligibility-changed": "Excluded by current settings or seen history",
};

function Research() {
  const params = useSearchParams();
  const urlRun = params.get("run");
  const account = useRead<Account>("/api/account");
  const stored = useRead<ResearchRun>(uuid(urlRun) ? "/api/research?runId=" + urlRun : null);
  const [latest, setLatest] = useState<ResearchRun>();
  const [prompt, setPrompt] = useState("");
  const [chosenSources, setSources] = useState<ResearchSource[]>();
  const [chosenCount, setCount] = useState<number>();
  const [chosenDifficulty, setDifficulty] = useState<string>();
  const [style, setStyle] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const enabledSources = account.data?.defaults?.sources ?? SOURCES.slice(0, 4);
  const sourceIds = (chosenSources ?? enabledSources).filter((source) => enabledSources.includes(source));
  const count = chosenCount ?? account.data?.defaults?.wordsPerRun ?? 5;
  const configured = account.data?.defaults?.difficulty;
  const difficulty = chosenDifficulty ?? (configured && configured !== "mixed" &&
    account.data?.settings.difficulties.includes(configured) ? configured : "mixed");
  const run = latest?.runId === urlRun ? latest : stored.data;

  async function discover(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      const result = await requestJson<ResearchRun>("/api/research", "POST", {
        requestId: crypto.randomUUID(), prompt, sourceIds, count, difficulty, style: style || undefined,
      }, AbortSignal.timeout(105_000));
      setLatest(result);
      window.history.replaceState(null, "", "/discover/ai?run=" + result.runId);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Couldn’t complete the research request.");
    } finally {
      setBusy(false);
    }
  }

  async function save(ids?: string[]) {
    if (!run || saving) return;
    setSaving(true);
    setNotice("");
    try {
      const result = await requestJson<{ run: ResearchRun; saved: string[] }>("/api/research", "PATCH", { runId: run.runId, ids });
      setLatest(result.run);
      refreshVocabulary();
      setNotice(result.saved.length ? `Saved ${result.saved.length} ${result.saved.length === 1 ? "word" : "words"}.`
        : "No words saved. The selected words may already be in your history or excluded by your settings.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Couldn’t save the results.");
    } finally {
      setSaving(false);
    }
  }

  return <div className="reading">
    <h1>Discover</h1>
    <nav className="segmented" aria-label="Discovery mode">
      <Link href="/discover">Explore</Link><Link href="/discover/ai" aria-current="page">AI discovery</Link>
    </nav>
    {account.error ? <ReadError error={account.error} reload={account.reload} /> : <>
      <p>Describe the vocabulary you want to explore. Each result is verified against the sources you choose.</p>
      <form onSubmit={discover}>
        <label className="research-field">What would you like to explore?
          <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} required maxLength={1000}
            placeholder="Words describing subtle forms of sadness" disabled={busy} />
        </label>
        <div className="category-rail" aria-label="Suggested prompts">
          {suggestions.map((text) => <button key={text} className="chip" type="button" onClick={() => setPrompt(text)} disabled={busy}>{text}</button>)}
        </div>
        <div className="filters research-filters">
          <label>Word count<select value={count} disabled={busy} onChange={(event) => setCount(Number(event.target.value))}>
            {[...new Set([5, 10, 15, count])].sort((a,b) => a - b).map((value) => <option key={value} value={value}>{value}</option>)}
          </select></label>
          <label>Difficulty<select value={difficulty} disabled={busy} onChange={(event) => setDifficulty(event.target.value)}>
            <option value="mixed">All enabled levels</option>
            {account.data?.settings.difficulties.map((level) => <option key={level} value={level}>{DIFFICULTY_INFO[level].label}</option>)}
          </select></label>
          <label>Style<select value={style} disabled={busy} onChange={(event) => setStyle(event.target.value)}>
            <option value="">All enabled styles</option>
            {account.data?.settings.styles.map((item) => <option key={item} value={item}>{STYLE_INFO[item].label}</option>)}
          </select></label>
        </div>
        <details>
          <summary>Dictionary sources · {sourceIds.length} selected</summary>
          <fieldset disabled={busy} className="preferences">
            <legend>Verify definitions with</legend>
            {enabledSources.map((id) => <label key={id} className="checkbox"><input type="checkbox" checked={sourceIds.includes(id)}
              onChange={(event) => setSources(event.target.checked ? [...sourceIds, id] : sourceIds.filter((item) => item !== id))} />
              {sourceLabels[id]}</label>)}
          </fieldset>
        </details>
        <button className="button primary discover-button" disabled={busy || !account.data || prompt.trim().length < 2 || !sourceIds.some((source) => source !== "tatoeba")}>
          {busy ? "Checking selected sources…" : "Discover words"}
        </button>
      </form>
      {notice && <p className="notice" role="status">{notice}</p>}
      {!run && stored.error && <ReadError error={stored.error} reload={stored.reload} />}
      {run && <section className="setting-section" aria-labelledby="results-heading">
        <h2 id="results-heading">Research results</h2>
        {run.status !== "running" && <ExportButton key={run.runId} scope={{ kind: "research", runId: run.runId }} />}
        <p role="status">{run.status === "running" ? "Checking selected sources…" : `${run.words.length} of ${run.requestedCount} requested words verified`}</p>
        {(run.aiStatus === "unavailable" || run.aiStatus === "quota" || run.aiStatus === "misconfigured") &&
          <p className="metadata">AI assistance unavailable. Results are verified by the selected sources.</p>}
        {run.aiStatus === "partial" && <p className="metadata">Some AI explanations were unavailable.</p>}
        {run.status === "running" && <button className="button" type="button" onClick={() => { setLatest(undefined); stored.reload(); }}>Refresh results</button>}
        {!!run.sourceErrors.length && <ul className="source-list">
          {run.sourceErrors.map((error) => <li key={error.sourceId}>{sourceLabels[error.sourceId]} · {error.code.replaceAll("-", " ")}</li>)}
        </ul>}
        {!!run.skipped.length && <ul className="source-list">
          {run.skipped.map((item) => <li key={item.reason}>{reasons[item.reason] ?? item.reason.replaceAll("-", " ")} · {item.count}</li>)}
        </ul>}
        {run.words.length > 0 && <>
          <button type="button" className="button" disabled={saving || run.savedIds.length === run.words.length} onClick={() => save()}>Save all eligible words</button>
          <ul className="word-list research-results">{run.words.map((word) => {
            const saved = run.savedIds.includes(word.id);
            const from = "/discover/ai?run=" + run.runId;
            return <li key={word.id}>
              <div>
                <Link href={{ pathname: "/word/" + word.id, query: { run: run.runId, from } }}>{word.word}</Link>
                <p>{word.definition}</p>
                {(word.example || word.enrichment?.example) && <blockquote>{word.example ?? word.enrichment?.example}</blockquote>}
                {!word.example && word.enrichment?.example && <p className="metadata">AI-generated example</p>}
                <span className="metadata">{word.partOfSpeech} · <SourceLink source={word.source} /></span>
              </div>
              <button type="button" className="button" disabled={saving || saved} aria-label={saved ? word.word + " saved" : "Save " + word.word}
                onClick={() => save([word.id])}>{saved ? "Saved" : "Save"}</button>
            </li>;
          })}</ul>
        </>}
      </section>}
    </>}
  </div>;
}

export default function ResearchPage() {
  return <Suspense fallback={<h1>Discover</h1>}><Research /></Suspense>;
}
