import { createHmac, createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { parseOwnerPasswordHash, verifyOwnerPassword } from "./owner-password";

const COOKIE = "wordme_session";
const OWNER = "owner";
const LIFETIME = 7 * 24 * 60 * 60;
type AuthResult = { ownerId: string; local: boolean; expiresAt: number } | { error: NextResponse };

export function response<T>(data: T, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

function localOwner(request: NextRequest) {
  const host = request.headers.get("host")?.replace(/:\d+$/, "");
  return process.env.NODE_ENV === "development" && process.env.WORDME_LOCAL_OWNER === "true" &&
    (host === "localhost" || host === "127.0.0.1" || host === "[::1]") &&
    !request.headers.has("forwarded");
}

function authConfig() {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) return;
  const encoded = process.env.WORDME_OWNER_PASSWORD_HASH?.trim();
  if (encoded) {
    const hash = parseOwnerPasswordHash(encoded);
    if (hash) return { secret, hash, credential: encoded };
    return;
  }
  const password = process.env.WORDME_OWNER_PASSWORD;
  const minPasswordLength = process.env.NODE_ENV === "development" ? 8 : 16;
  if (password && password.length >= minPasswordLength) return { secret, password, credential: password };
}

export function authReady() {
  return !!authConfig();
}

function equal(a: string, b: string) {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}

function sign(expiry: string, config: NonNullable<ReturnType<typeof authConfig>>) {
  const signature = createHmac("sha256", config.secret).update(OWNER + ":" + expiry);
  if (config.hash) signature.update(":" + config.credential);
  return signature.digest("base64url");
}

export function offlineScope(ownerId: string) {
  const config = authConfig();
  const key = config?.secret ?? "wordme-local-development";
  return createHmac("sha256", key).update("offline:" + ownerId).update(config?.credential ?? "").digest("base64url");
}

export function mutationAllowed(request: NextRequest) {
  const origin = request.headers.get("origin");
  const configured = process.env.WORDME_PUBLIC_ORIGIN?.trim();
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  try {
    const url = origin && new URL(origin);
    return !!url && ["http:", "https:"].includes(url.protocol) && url.origin === origin &&
      (configured ? url.origin === new URL(configured).origin : url.host === request.headers.get("host")) &&
      request.headers.get("content-type")?.split(";")[0] === "application/json";
  } catch {
    return false;
  }
}

export function authorize(request: NextRequest): AuthResult {
  if (localOwner(request)) return { ownerId: OWNER, local: true, expiresAt: Date.now() + 24 * 60 * 60 * 1000 };
  const config = authConfig();
  if (!config) return { error: response({ message: "Owner sign-in is not configured." }, 503) };
  const [expiry, signature, extra] = request.cookies.get(COOKIE)?.value.split(".") ?? [];
  if (!signature || extra !== undefined || !/^\d{10}$/.test(expiry) ||
    Number(expiry) <= Math.floor(Date.now() / 1000) || !equal(signature, sign(expiry, config))) {
    return { error: response({ message: "Sign in to open your vocabulary." }, 401) };
  }
  return { ownerId: OWNER, local: false, expiresAt: Number(expiry) * 1000 };
}

// Single-owner sign-in has one shared retry window per application worker.
let failures = 0;
let retryAfter = 0;
export async function login(request: NextRequest) {
  if (!mutationAllowed(request)) return response({ message: "Request origin was rejected." }, 403);
  const config = authConfig();
  if (!config) return response({ message: "Owner sign-in is not configured." }, 503);
  const now = Date.now();
  if (now >= retryAfter) {
    failures = 0;
    retryAfter = now + 60_000;
  }
  if (failures >= 8) return response({ message: "Too many attempts. Try again in a minute." }, 429);
  failures++;
  const supplied = (await readPayload(request, 1000))?.password;
  const valid = typeof supplied === "string" && (config.hash
    ? await verifyOwnerPassword(supplied, config.hash)
    : equal(supplied, config.password));
  if (!valid) return response({ message: "Incorrect password." }, 401);
  failures = 0;
  const expiry = String(Math.floor(now / 1000) + LIFETIME);
  const result = response({ ok: true });
  result.cookies.set(COOKIE, expiry + "." + sign(expiry, config), {
    httpOnly: true, sameSite: "strict", path: "/", maxAge: LIFETIME,
    secure: process.env.NODE_ENV === "production",
  });
  return result;
}

export function logout(request: NextRequest) {
  if (!mutationAllowed(request)) return response({ message: "Request origin was rejected." }, 403);
  const result = response({ ok: true });
  result.cookies.set(COOKIE, "", { path: "/", maxAge: 0, httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production" });
  return result;
}

export async function readPayload(request: NextRequest, maxBytes = 16384): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get("content-length")) > maxBytes || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => {});
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    const payload: unknown = JSON.parse(text + decoder.decode());
    return payload && typeof payload === "object" && !Array.isArray(payload) ? payload as Record<string, unknown> : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}
