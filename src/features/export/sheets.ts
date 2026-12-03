import { envFlag } from "../../lib/environment";
import type { SheetsPayload } from "./contracts";

export function sheetsConfig() {
  if (!envFlag("SHEETS_EXPORT_ENABLED")) return null;
  const url = process.env.SHEETS_API_URL?.trim();
  const secret = process.env.SHEETS_API_SECRET?.trim();
  if (!url || !secret || secret.length < 16 || secret.length > 512 ||
      !/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)) return null;
  return { url, secret };
}

export type SheetSuccess = { inserted: number; updated: number; url: string };
const verifiedUrl = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]+\/edit(?:#gid=\d+)?$/;
const messages: Record<string, string> = {
  UNAUTHORIZED: "Apps Script rejected the shared secret.",
  BUSY: "The spreadsheet is busy. Try again.",
  INVALID_PAYLOAD: "Apps Script rejected the export schema.",
  SCHEMA_MISMATCH: "The destination tab has incompatible headers.",
  DUPLICATE_ID: "The destination tab contains duplicate or empty Word IDs.",
  PAYLOAD_CHANGED: "This export ID already exists with a different payload.",
  SNAPSHOT_CHANGED: "The research tab exists with different contents.",
  NOT_CONFIGURED: "Apps Script needs a configured spreadsheet ID.",
  WRITE_FAILED: "Apps Script couldn’t finish writing. Retry to resume the export.",
};

export async function sendToSheets(config: NonNullable<ReturnType<typeof sheetsConfig>>, payload: SheetsPayload): Promise<SheetSuccess> {
  const signal = AbortSignal.timeout(12_000);
  let response: Response;
  try {
    response = await fetch(config.url, {
      method: "POST", redirect: "manual", cache: "no-store", signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, secret: config.secret }),
    });
    if ([301, 302, 303].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location?.startsWith("https://script.googleusercontent.com/")) {
        throw new Error("REDIRECT");
      }
      response = await fetch(location, { redirect: "error", cache: "no-store", signal });
    }
  } catch (error) {
    if (error instanceof Error && error.message === "REDIRECT") throw new Error("Check the Apps Script deployment and access settings.");
    throw new Error(signal.aborted ? "The spreadsheet didn’t respond in time. Retry to resume the export."
      : "Couldn’t reach Apps Script. Retry to resume the export.");
  }
  if (response.status === 429) throw new Error("Google Sheets quota reached. Try again later.");
  if (response.status === 401 || response.status === 403) throw new Error("Apps Script deployment did not authorize the export.");
  if (!response.ok) throw new Error("Apps Script reported an HTTP failure.");
  const result = await response.json().catch(() => null);
  if (result?.success === false) throw new Error(messages[result.code] ?? "Apps Script rejected the export.");
  if (result?.success !== true || result.exportId !== payload.exportId ||
      !Number.isInteger(result.inserted) || result.inserted < 0 || !Number.isInteger(result.updated) || result.updated < 0 ||
      result.inserted + result.updated > payload.records.length || typeof result.url !== "string" || !verifiedUrl.test(result.url)) {
    throw new Error("Apps Script returned an invalid export result.");
  }
  return { inserted: result.inserted, updated: result.updated, url: result.url };
}
