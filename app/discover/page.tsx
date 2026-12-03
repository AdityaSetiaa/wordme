"use client";

import Link from "next/link";
import { Suspense, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { WordContent } from "@/src/components/word";
import { CATEGORY_INFO, DIFFICULTY_INFO, STYLE_INFO, DEFAULT_SETTINGS, isDifficulty, isDiscoveryCategory, isStyle, type CollectedWord, type NextWord } from "@/src/features/vocabulary/catalog";
import { ReadError, refreshVocabulary, requestJson, useRead } from "@/src/components/api";
import type { Account } from "@/src/features/vocabulary/account-types";

const outcomes = {
  "no-categories": "Enable a category in Settings to discover more words.",
  "no-levels": "Enable a difficulty level in Settings or choose another filter.",
  "no-styles": "Enable a style in Settings or choose another filter.",
  exhausted: "You’ve seen all the available words for these filters. Try another category, level or style.",
  error: "The word sources are temporarily unavailable. Try again.",
  offline: "You’re offline. Reconnect to discover a new word.",
};

function Explore() {
  const account = useRead<Account>("/api/account");
  const settings = account.data?.settings ?? DEFAULT_SETTINGS;
  const [fresh, setFresh] = useState<CollectedWord>();
  const params = useSearchParams();
  const mode = params.get("category");
  const difficulty = params.get("level");
  const style = params.get("style");
  const word = account.data?.recent.find((word) => word.id === fresh?.id) ?? fresh ?? account.data?.recent[0];
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<keyof typeof outcomes>();
  const pending = useRef(false);
  const category = isDiscoveryCategory(mode) && settings.enabled.includes(mode) ? mode : "random";
  const configured = account.data?.defaults?.difficulty;
  const level = isDifficulty(difficulty) && settings.difficulties.includes(difficulty) ? difficulty
    : difficulty === null && isDifficulty(configured) && settings.difficulties.includes(configured) ? configured : "mixed";
  const register = isStyle(style) && settings.styles.includes(style) ? style : "";
  const from = "/discover" + (params.size ? "?" + params : "");

  function filter(key: string, value: string) {
    const next = new URLSearchParams(window.location.search);
    if (value) next.set(key, value);
    else next.delete(key);
    window.history.replaceState(null, "", "/discover" + (next.size ? "?" + next : ""));
  }

  async function load() {
    if (pending.current) return;
    if (!navigator.onLine) {
      setOutcome("offline");
      return;
    }
    pending.current = true;
    setBusy(true);
    setOutcome(undefined);
    try {
      const next = await requestJson<NextWord & { word?: CollectedWord }>("/api/discover", "POST", {
        mode: category, difficulty: level, style: register || undefined,
      }, AbortSignal.timeout(50_000));
      if (next.status !== "ok") {
        setOutcome(next.status);
        return;
      }
      if ("firstSeenAt" in next.word) setFresh(next.word);
      refreshVocabulary();
    } catch {
      setOutcome(navigator.onLine ? "error" : "offline");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <div className="reading">
    <h1>Discover</h1>
    <nav className="segmented" aria-label="Discovery mode">
      <Link href="/discover" aria-current="page">Explore</Link><Link href="/discover/ai">AI discovery</Link>
    </nav>
    {account.error ? <ReadError error={account.error} reload={account.reload} /> : <>
    <div className="category-rail" aria-label="Word category" role="group">
      <button className="chip" type="button" aria-pressed={category === "random"} disabled={busy} onClick={() => filter("category", "")}>Random</button>
      {settings.enabled.map((item) => <button className="chip" key={item} type="button" aria-pressed={category === item}
        disabled={busy} onClick={() => filter("category", item)}>{CATEGORY_INFO[item].label}</button>)}
    </div>
    <div className="filters">
      <label>Difficulty<select value={level} disabled={busy} onChange={(event) => filter("level", event.target.value)}>
        <option value="mixed">All levels</option>
        {settings.difficulties.map((item) => <option key={item} value={item}>{DIFFICULTY_INFO[item].label}</option>)}
      </select></label>
      <label>Style<select value={register} disabled={busy} onChange={(event) => filter("style", event.target.value)}>
        <option value="">All styles</option>
        {settings.styles.map((item) => <option key={item} value={item}>{STYLE_INFO[item].label}</option>)}
      </select></label>
    </div>
    <div aria-busy={busy} aria-live="polite">
      {word ? <WordContent key={word.id} word={word} current={word} back={from} /> :
        <div className="word-card empty-card"><h2>Find a new word</h2><p>Choose a category or see what turns up at random.</p></div>}
    </div>
    {outcome && <p className="notice" role="status">{outcomes[outcome]}{outcome.startsWith("no-") && <> <Link href="/settings#discovery">Discovery settings</Link></>}</p>}
    <button type="button" className="button primary discover-button" onClick={load} disabled={busy || !account.data}>
      {busy && <span className="spinner" aria-hidden="true" />}
      {busy ? "Finding a word…" : outcome === "error" || outcome === "offline" ? "Try again" : "New word"}
    </button>
    </>}
  </div>;
}

export default function DiscoverPage() {
  return <Suspense fallback={<h1>Discover</h1>}><Explore /></Suspense>;
}
