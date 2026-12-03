import type { OfflineSnapshot } from "./contracts";

const name = "wordme-offline";
const storeName = "library";
const activeKey = "active";
const maxBytes = 5 * 1024 * 1024;

type State = { enabled: boolean; generation: string; snapshot?: OfflineSnapshot };
const initial: State = { enabled: false, generation: "initial" };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Offline storage is unavailable."));
  });
}

async function transact(change?: (state: State) => State): Promise<State> {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, change ? "readwrite" : "readonly");
      const store = tx.objectStore(storeName);
      const request = store.get(activeKey);
      let value = initial;
      request.onsuccess = () => {
        const old: State = request.result ?? initial;
        value = change ? change(old) : old;
        if (value !== old) store.put(value, activeKey);
      };
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

const eventName = "wordme:offline";
let channel: BroadcastChannel | undefined;

function broadcast() {
  window.dispatchEvent(new Event(eventName));
  (typeof BroadcastChannel !== "undefined" ? channel ??= new BroadcastChannel(eventName) : undefined)?.postMessage("changed");
}

export function onOfflineCacheChange(listener: () => void) {
  window.addEventListener(eventName, listener);
  const subscriber = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(eventName) : undefined;
  subscriber?.addEventListener("message", listener);
  return () => {
    window.removeEventListener(eventName, listener);
    subscriber?.close();
  };
}

export async function offlineState() {
  const state = await transact((current) => current.snapshot && current.snapshot.expiresAt <= Date.now()
    ? { enabled: current.enabled, generation: crypto.randomUUID() }
    : current);
  return { enabled: state.enabled, snapshot: state.snapshot };
}

export async function setOfflineEnabled(enabled: boolean) {
  await transact(() => ({ enabled, generation: crypto.randomUUID() }));
  broadcast();
}

export async function clearOfflineCopy(disable = false) {
  await transact((state) => state.enabled || state.snapshot
    ? { enabled: !disable && state.enabled, generation: crypto.randomUUID() }
    : state);
  broadcast();
}

export async function removeOfflineWord(id: string) {
  await transact((state) => {
    if (!state.enabled) return state;
    const snapshot = state.snapshot;
    const words = snapshot?.words.filter((word) => word.id !== id);
    return { ...state, generation: crypto.randomUUID(),
      snapshot: snapshot && words ? { ...snapshot, words, total: snapshot.total - (snapshot.words.length - words.length) } : undefined };
  });
  broadcast();
}

export async function syncOfflineCopy(signal?: AbortSignal) {
  const start = await transact();
  if (!start.enabled || signal?.aborted) return;
  const response = await fetch("/api/offline", { signal, cache: "no-store", credentials: "same-origin" });
  if (response.status === 401) {
    if (!signal?.aborted) {
      await transact((state) => state.generation === start.generation
        ? { enabled: false, generation: crypto.randomUUID() } : state);
      broadcast();
    }
    return;
  }
  if (!response.ok) throw new Error("Couldn’t update the offline library.");
  const snapshot: OfflineSnapshot = await response.json();
  if (!snapshot.scope || !Array.isArray(snapshot.words) || !(snapshot.expiresAt > Date.now()) ||
      !Number.isFinite(snapshot.syncedAt) || !Number.isInteger(snapshot.total)) throw new Error("Invalid offline library.");
  const retained: OfflineSnapshot["words"] = [];
  const bytes = new TextEncoder();
  let used = 0;
  for (const word of snapshot.words) {
    used += bytes.encode(JSON.stringify(word)).byteLength;
    if (used > maxBytes) break;
    retained.push(word);
  }
  await transact((state) => {
    if (signal?.aborted || !state.enabled || state.generation !== start.generation) return state;
    if (state.snapshot && state.snapshot.syncedAt > snapshot.syncedAt) return state;
    return { ...state, snapshot: { ...snapshot, words: retained },
      generation: state.snapshot && state.snapshot.scope !== snapshot.scope ? crypto.randomUUID() : state.generation };
  });
  broadcast();
}
