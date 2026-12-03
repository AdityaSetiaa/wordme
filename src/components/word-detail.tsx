"use client";

import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { uuid } from "@/src/features/research/contracts";
import type { WordView } from "@/src/features/vocabulary/account-types";
import { ReadError, refreshVocabulary, requestJson, useRead } from "./api";
import { WordContent } from "./word";

export function WordDetail({ id }: { id: string }) {
  const from = useSearchParams().get("from") ?? "";
  const router = useRouter();
  const run = useSearchParams().get("run");
  const research = uuid(run);
  const library = from === "/library" || from.startsWith("/library?");
  const back = research ? "/discover/ai?run=" + run
    : library || from === "/" || from.startsWith("/discover?") ? from : "/discover";
  const result = useRead<WordView>((research ? "/api/research?runId=" + run + "&id=" : "/api/collection?id=") + encodeURIComponent(id));
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const forget = useRef<HTMLDialogElement>(null);
  const active = !!result.data?.collected && result.data.collected.removedAt === null;

  useEffect(() => {
    if (active) void requestJson("/api/collection", "PATCH", { id, operation: "view" }).catch(() => {});
  }, [active, id]);

  async function action(operation: "remove" | "restore" | "forget" | "save") {
    setBusy(true);
    try {
      if (operation === "save" && research) {
        const result = await requestJson<{ saved: string[] }>("/api/research", "PATCH", { runId: run, ids: [id] });
        if (!result.saved.length) throw new Error("This result is already in your history or is excluded by your settings.");
      } else {
        await requestJson("/api/collection", "PATCH", { id, operation, confirmation: operation === "forget" });
      }
      if (operation === "forget") {
        forget.current?.close();
        router.replace(back);
      }
      refreshVocabulary();
      setFailure("");
    } catch (error) {
      if (operation === "forget") forget.current?.close();
      setFailure(error instanceof Error ? error.message : "Couldn’t update the word.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="reading">
    <Link className="back" href={back}><ArrowLeft size={17} aria-hidden="true" /> {research ? "Research results" : library ? "Library" : back === "/" ? "Today" : "Discover"}</Link>
    {result.loading ? <p role="status">Loading word…</p> : result.data ? <>
      <WordContent key={id} word={result.data.word} current={result.data.collected} readOnly={research && !result.data.collected} detail />
      {research && !result.data.collected && <button type="button" className="button primary" disabled={busy}
        onClick={() => action("save")}>Save to library</button>}
      {result.data.collected && <section className="setting-section">
        <h2>Manage word</h2>
        <div className="word-actions">
          <button className="button" disabled={busy} onClick={() => action(active ? "remove" : "restore")}>
            {active ? "Remove from library" : "Restore to library"}
          </button>
          <button className="button danger" disabled={busy} onClick={() => forget.current?.showModal()}>Forget word</button>
        </div>
        <dialog ref={forget} aria-labelledby="forget-title">
          <h2 id="forget-title">Forget this word?</h2>
          <p>This deletes its collection history and lets Discover find it again.</p>
          <div className="word-actions">
            <button className="button" disabled={busy} onClick={() => forget.current?.close()}>Cancel</button>
            <button className="button danger" disabled={busy} onClick={() => action("forget")}>Forget word</button>
          </div>
        </dialog>
      </section>}
      {failure && <p className="notice" role="alert">{failure}</p>}
    </> : result.error?.message === "Word unavailable." ? <>
      <h1>Word unavailable</h1><Link className="button primary" href="/discover">Discover a word</Link>
    </> : result.error && <ReadError error={result.error} reload={result.reload} />}
  </div>;
}
