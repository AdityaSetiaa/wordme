"use client";

import Link from "next/link";
import { clearOfflineCopy, removeOfflineWord } from "@/src/features/offline/cache";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

class RequestError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

export async function requestJson<T = unknown>(url: string, method = "GET", payload?: unknown, signal?: AbortSignal): Promise<T> {
  if (!navigator.onLine) throw new RequestError(503, "You’re offline. Reconnect to continue.");
  const result = await fetch(url, {
    method, signal, cache: "no-store",
    ...(method !== "GET" ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload ?? {}) } : {}),
  });
  const data = await result.json().catch(() => null);
  if (result.status === 401 || (result.ok && method === "DELETE" && url === "/api/session")) {
    await clearOfflineCopy(true).catch(() => {});
  } else if (result.ok && method === "DELETE" && url === "/api/account") {
    await clearOfflineCopy().catch(() => {});
  } else if (result.ok && method === "PATCH" && url === "/api/collection" && payload && typeof payload === "object") {
    const { id, operation } = payload as { id?: unknown; operation?: unknown };
    if (typeof id === "string" && (operation === "forget" || operation === "remove")) {
      await removeOfflineWord(id).catch(() => {});
    }
  }
  if (!result.ok) throw new RequestError(result.status, data?.message ?? "Couldn’t complete the request.");
  return data as T;
}

const listeners = new Set<() => void>();
let version = 0;

export function refreshVocabulary() {
  version++;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useVocabularyRevision() {
  return useSyncExternalStore(subscribe, () => version, () => 0);
}

export function useRead<T>(url: string | null, method = "GET", delay = 0) {
  const revision = useVocabularyRevision();
  const [result, setResult] = useState<{ url: string; data?: T; error?: Error }>();
  const reload = useCallback(() => refreshVocabulary(), []);
  useEffect(() => {
    if (!url) return;
    let current = true;
    const timer = setTimeout(() => {
      requestJson<T>(url, method).then(
        (data) => { if (current) setResult({ url, data }); },
        (error: Error) => { if (current) setResult({ url, error }); },
      );
    }, delay);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [url, revision, method, delay]);
  const current = result?.url === url ? result : undefined;
  const setData = (data: T) => { if (url) setResult({ url, data }); };
  return { ...current, reload, setData, loading: !!url && !current };
}

export function ReadError({ error, reload }: { error: Error; reload: () => void }) {
  const signIn = error instanceof RequestError && error.status === 401;
  return <div role="alert"><p>{error.message}</p>{signIn
    ? <Link className="button primary" href="/sign-in">Sign in</Link>
    : <button className="button" type="button" onClick={reload}>Try again</button>}</div>;
}
