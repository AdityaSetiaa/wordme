"use client";

import { useRef, useState } from "react";
import { requestJson, useRead } from "./api";
import type { ExportResult, ExportScope } from "@/src/features/export/contracts";
import { uuid } from "@/src/features/research/contracts";

export function ExportButton({ scope }: { scope: ExportScope }) {
  const config = useRead<{ enabled: boolean }>("/api/export");
  const id = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ExportResult>();
  const [error, setError] = useState("");
  const key = "wordme:export:" + (scope.kind === "library" ? "library" : scope.runId);

  async function run() {
    if (busy) return;
    let previous: string | null = null;
    try { previous = sessionStorage.getItem(key); } catch {}
    id.current ??= uuid(previous) ? previous : crypto.randomUUID();
    const requestId = id.current;
    try { sessionStorage.setItem(key, requestId); } catch {}
    setBusy(true);
    setError("");
    try {
      for (let turn = 0; turn < 600; turn++) {
        const next = await requestJson<ExportResult>("/api/export", "POST", { requestId, ...scope }, AbortSignal.timeout(35_000));
        setResult(next);
        if (next.status === "failed") {
          setError(next.message ?? "Couldn’t export this batch.");
          break;
        }
        if (next.status === "complete") {
          id.current = null;
          try { sessionStorage.removeItem(key); } catch {}
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn’t export to Google Sheets.");
    } finally {
      setBusy(false);
    }
  }

  if (!config.data?.enabled) return config.data ? <p className="metadata">Google Sheets export is unavailable.</p> : null;
  return <div className="export-controls">
    <button className="button" type="button" disabled={busy} onClick={run}>{busy ? "Exporting…" : error ? "Retry export" : "Export to Google Sheets"}</button>
    {result?.status === "complete" && result.url && <a className="back" href={result.url} target="_blank" rel="noreferrer">Open Google Sheet</a>}
    {busy && !!result?.batches && <p className="metadata" role="status">{result.completedBatches} of {result.batches} batches exported</p>}
    {error && <p className="notice" role="alert">{error} Your vocabulary is still saved.</p>}
  </div>;
}
