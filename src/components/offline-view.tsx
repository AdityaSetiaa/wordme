"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useVocabularyRevision } from "./api";
import { WordContent } from "./word";
import { isWordId } from "@/src/features/vocabulary/account-types";
import { type OfflineSnapshot, offlineWordLimit } from "@/src/features/offline/contracts";
import { offlineState, onOfflineCacheChange, setOfflineEnabled, syncOfflineCopy } from "@/src/features/offline/cache";
import { useOnline } from "@/src/features/offline/online";

function useOfflineSnapshot() {
  const [state, setState] = useState<{ enabled: boolean; snapshot?: OfflineSnapshot; failed?: boolean }>();
  useEffect(() => {
    let stopped = false;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    async function update() {
      try {
        const snapshot = await offlineState();
        if (!stopped) {
          setState(snapshot);
          clearTimeout(expiry);
          if (snapshot.snapshot) expiry = setTimeout(update, Math.max(1, snapshot.snapshot.expiresAt - Date.now()));
        }
      } catch {
        if (!stopped) setState({ enabled: false, failed: true });
      }
    }
    const unsubscribe = onOfflineCacheChange(() => void update());
    void update();
    return () => { stopped = true; clearTimeout(expiry); unsubscribe(); };
  }, []);
  return state;
}

export function OfflineSync() {
  const online = useOnline();
  const revision = useVocabularyRevision();
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    let stopped = false;
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).then(async () => {
      const registration = await navigator.serviceWorker.ready;
      if (!stopped && navigator.onLine) registration.active?.postMessage("refresh-shell");
    }).catch(() => {});
    return () => { stopped = true; };
  }, [online]);

  useEffect(() => {
    if (!online || !("indexedDB" in window)) return;
    const abort = new AbortController();
    const timer = setTimeout(() => void syncOfflineCopy(abort.signal).catch(() => {}), 350);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [online, revision]);
  return null;
}

export function OfflineCopyControls() {
  const state = useOfflineSnapshot();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const enabled = state?.enabled;
  if (!state) return null;

  async function change(enable: boolean) {
    setBusy(true);
    setError("");
    try {
      await setOfflineEnabled(enable);
      if (enable) await syncOfflineCopy();
    } catch {
      setError("Couldn’t update this browser’s offline copy.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="export-controls">
    <button type="button" className="button" disabled={busy || state.failed} onClick={() => change(!enabled)}>
      {enabled ? "Remove offline copy" : "Make library available offline"}
    </button>
    {state.snapshot && <a className="back" href="/offline">Open offline library</a>}
    {enabled && !state.snapshot && !busy && <button className="button" type="button" onClick={() => change(true)}>Retry offline sync</button>}
    {busy && <p className="metadata" role="status">Updating offline copy…</p>}
    {error && <p className="notice" role="alert">{error}</p>}
    {state.failed && <p className="metadata">This browser couldn’t open offline storage.</p>}
  </div>;
}

export function OfflineView() {
  const pathname = usePathname();
  const params = useSearchParams();
  const online = useOnline();
  const state = useOfflineSnapshot();
  const [query, setQuery] = useState("");
  const requested = pathname === "/offline" ? params.get("word") : pathname.startsWith("/word/") ? pathname.slice(6) : null;
  const id = isWordId(requested) ? requested : null;
  const snapshot = state?.snapshot;
  const word = id ? snapshot?.words.find((word) => word.id === id) : undefined;
  const normalized = query.trim().toLowerCase();
  const words = normalized ? snapshot?.words.filter((word) =>
    word.word.toLowerCase().includes(normalized) || word.definition.toLowerCase().includes(normalized)) : snapshot?.words;
  const back = id ? "/word/" + id : "/library";
  return <div className="reading offline-view">
    <p className="eyebrow">{online ? "Offline copy" : "You’re offline"}</p>
    {!word && <h1>Offline library</h1>}
    <p>Read-only copy. Discovery, editing, practice sessions and exports need a connection.</p>
    <a className="back" href={online ? back : "/offline"}>{online ? "Return to Wordme" : "Offline library"}</a>
    {!state ? <p role="status">Loading the offline copy…</p> : !snapshot ? <>
      <p>There’s no current offline copy on this browser. Open your library online to enable or refresh one.</p>
      <p className="metadata">The most recent {offlineWordLimit} eligible words can be saved.</p>
    </> : <>
      <p className="metadata">Last synced {new Date(snapshot.syncedAt).toLocaleString()} · {snapshot.words.length} of {snapshot.total} collected words</p>
      {id ? word ? <WordContent word={word} detail readOnly showAudio={false} /> :
        <p>This word isn’t in the offline copy.</p> : <>
        <label className="library-search">Search the offline copy
          <input type="search" value={query} maxLength={100} onChange={(event) => setQuery(event.target.value)} />
        </label>
        {words?.length ? <ul className="word-list">{words.map((word) => <li key={word.id}>
          <a href={"/offline?word=" + encodeURIComponent(word.id)}>
            <span>{word.word}</span><p>{word.definition}</p><small>{word.partOfSpeech}{word.learned ? " · Learned" : ""}</small>
          </a>
        </li>)}</ul> : <p>{normalized ? "No cached words match." : "This copy has no collected words."}</p>}
      </>}
    </>}
  </div>;
}
