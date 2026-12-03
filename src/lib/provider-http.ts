import { lookup } from "node:dns";
import { setTimeout as sleep } from "node:timers/promises";
import ipaddr from "ipaddr.js";
import { Agent } from "undici";
import { allowedDomain, scrapeLimits } from "./environment";

const publicHosts = new Set(["en.wiktionary.org", "api.datamuse.com", "api.dictionaryapi.dev"]);
export const publicAddress = (address: string) => {
  try { return ipaddr.process(address).range() === "unicast"; }
  catch { return false; }
};

const dispatcher = new Agent({
  connect: {
    lookup(host, options, callback) {
      lookup(host, { all: true, family: options.family }, (err, addresses) => {
        if (err) return callback(err, "", 0);
        if (!addresses.length || addresses.some(({ address }) => !publicAddress(address))) {
          return callback(new Error("Non-public provider address"), "", 0);
        }
        if (options.all) callback(null, addresses);
        else callback(null, addresses[0].address, addresses[0].family);
      });
    },
  },
});

let active = 0;
const queued: (() => void)[] = [];
const nextAt = new Map<string, number>();

async function enter(max: number, signal: AbortSignal) {
  if (active < max) { active++; return; }
  await new Promise<void>((resolve, reject) => {
    const enterQueue = () => {
      active++;
      signal.removeEventListener("abort", abort);
      resolve();
    };
    const abort = () => {
      const index = queued.indexOf(enterQueue);
      if (index !== -1) queued.splice(index, 1);
      reject(signal.reason);
    };
    queued.push(enterQueue);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
  });
}

export async function fetchProvider(url: URL, timeoutMs: number, headers?: Record<string, string>) {
  if (url.protocol !== "https:" || !publicHosts.has(url.hostname) || !allowedDomain(url.hostname) ||
      url.port || url.username || url.password) throw new Error("Provider URL not allowed");
  const limits = scrapeLimits();
  const signal = AbortSignal.timeout(Math.min(limits.timeoutMs, timeoutMs));
  await enter(limits.concurrent, signal);
  try {
    while (limits.delayMs) {
      const wait = (nextAt.get(url.hostname) ?? 0) - Date.now();
      if (wait <= 0) {
        nextAt.set(url.hostname, Date.now() + limits.delayMs);
        break;
      }
      await sleep(wait, undefined, { signal });
    }
    const options: RequestInit & { dispatcher: Agent } = { headers, signal, redirect: "manual", cache: "no-store", dispatcher };
    const res = await fetch(url.href, options);
    if (!res.ok) {
      void res.body?.cancel().catch(() => {});
      return { status: res.status, json: null };
    }
    // The lexical endpoints are intentionally bounded. Never parse an unbounded dump in a request.
    const reader = res.body?.getReader();
    if (!reader) throw new Error("Missing provider body");
    const text = new TextDecoder();
    let size = 0;
    let result = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 1024 * 1024) {
          void reader.cancel().catch(() => {});
          throw new Error("Provider body too large");
        }
        result += text.decode(value, { stream: true });
      }
      return { status: res.status, json: JSON.parse(result + text.decode()) as unknown };
    } finally { reader.releaseLock(); }
  } finally {
    active--;
    queued.shift()?.();
  }
}
