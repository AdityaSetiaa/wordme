import { response } from "./session";

const limits = { discover: 24, research: 6, enrich: 8, export: 55, practice: 60, offline: 40 } as const;
type Operation = keyof typeof limits;
const buckets = new Map<Operation, { count: number; ends: number }>();

// Wordme has one authenticated owner. Concurrency-sensitive writes also use MongoDB guards.
export function budget(action: Operation) {
  const now = Date.now();
  const current = buckets.get(action);
  const bucket = current && current.ends > now ? current : { count: 0, ends: now + 60_000 };
  buckets.set(action, bucket);
  if (bucket.count >= limits[action]) {
    const result = response({ message: "Too many requests. Try again shortly." }, 429);
    result.headers.set("Retry-After", String(Math.ceil((bucket.ends - now) / 1000)));
    return result;
  }
  bucket.count++;
  return null;
}

export function metric(action: Operation, started: number, status: number, items?: number) {
  console.info(JSON.stringify({ action, status, durationMs: Date.now() - started, items }));
}
