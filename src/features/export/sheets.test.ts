import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, test } from "bun:test";
import { columns, type SheetsPayload } from "./contracts";
import { toRow } from "./service";
import { sendToSheets } from "./sheets";
import type { Word } from "../vocabulary/catalog";

const source = readFileSync(new URL("../../../scripts/google-sheets.gs", import.meta.url), "utf8");
const WORD: Word = {
  id: "quiet", word: "quiet", definition: "A state of silence.", partOfSpeech: "noun", senseId: "noun", example: "It was quiet.",
  synonyms: [], antonyms: [], discoveryCategories: ["general"], source: { provider: "wordnet", url: "https://en-word.net/", retrievedAt: 1000 },
};
const row = toRow(WORD);
const secret = "temporary-export-test-secret";
const send = (id: string, records = [row]): SheetsPayload => ({
  schemaVersion: 1, action: "upsertVocabulary", exportId: id.repeat(64), columns, records,
});

function appsScript() {
  let interrupted = false;
  const tables = new Map<string, { data: string[][]; metadata: [string, string][] }>();
  const sheets = new Map<string, ReturnType<typeof create>>();
  let lockHeld = false;
  let busy = false;
  const create = (name: string) => {
    const data: string[][] = [];
    const metadata: [string, string][] = [];
    tables.set(name, { data, metadata });
    return {
      getLastRow: () => data.length,
      getLastColumn: () => data[0]?.length ?? 0,
      getMaxRows: () => 1000, getSheetId: () => tables.size, setFrozenRows() {},
      addDeveloperMetadata: (key: string, value: string) => metadata.push([key, value]),
      getDeveloperMetadata: () => metadata.map(([key, value]) => ({ getKey: () => key, getValue: () => value })),
      getRange(row: number, col: number, n: number, m: number) {
        return {
          setNumberFormat() { return this; },
          setFontWeight() {},
          setValues(rows: string[][]) {
            if (interrupted && name === "Vocabulary" && row > 1) { interrupted = false; throw new Error("write interrupted"); }
            for (let index = 0; index < rows.length; index++) data[row + index - 1] = rows[index];
          },
          getDisplayValues: () => Array.from({ length: n }, (_, r) => Array.from({ length: m }, (_, c) =>
            data[row + r - 1]?.[col + c - 1]?.replace(/^'/, "") ?? "")),
        };
      },
    };
  };
  const context = {
    Utilities: {
      Charset: { UTF_8: "utf8" }, DigestAlgorithm: { SHA_256: "sha256" },
      computeDigest: (algorithm: string, text: string) => Array.from(createHash(algorithm).update(text).digest()),
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (key: string) => key === "API_SECRET" ? secret : "sheet123" }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (string: string) => ({ setMimeType: () => JSON.parse(string) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => { if (busy) return false; lockHeld = true; return true; }, releaseLock: () => { lockHeld = false; } }) },
    SpreadsheetApp: {
      flush() {},
      openById() {
        if (!lockHeld) throw new Error("opened before lock");
        return { getId: () => "sheet123", getSheetByName: (name: string) => sheets.get(name),
          insertSheet: (name: string) => { const sheet = create(name); sheets.set(name, sheet); return sheet; } };
      },
    },
  };
  const handler = runInNewContext(source + "\n;doPost;", context) as (event: unknown) => Record<string, unknown>;
  return {
    tables, setBusy: () => { busy = true; }, interrupt: () => { interrupted = true; },
    request: (payload: SheetsPayload, auth = secret) => handler({ postData: { contents: JSON.stringify({ ...payload, secret: auth }) } }),
  };
}

test("Apps Script resumes a failed write, prevents formulas, rejects stale writes and conflicting IDs", () => {
  const script = appsScript();
  const literal = { ...row, "Usage Context": "\t =IMPORTXML(\"https://example.com\",\"//p\")" };
  const payload = send("a", [literal]);
  expect(script.request(payload, "wrong")).toEqual({ success: false, code: "UNAUTHORIZED" });
  expect(script.tables.size).toBe(0);
  script.interrupt();
  expect(script.request(payload)).toEqual({ success: false, code: "WRITE_FAILED" });
  expect(script.request(payload)).toMatchObject({ success: true, inserted: 1, updated: 0 });
  expect(script.request(payload)).toMatchObject({ success: true, inserted: 1, updated: 0 });
  expect(script.tables.get("Vocabulary")?.data[1][6]).toBe("'" + literal["Usage Context"]);
  expect(script.request(send("a", [{ ...literal, Meaning: "Changed" }]))).toEqual({ success: false, code: "PAYLOAD_CHANGED" });
  expect(script.request(send("b", [{ ...row, Meaning: "Older", "Last Updated": new Date(1).toISOString() }])))
    .toMatchObject({ success: true, inserted: 0, updated: 0 });
  expect(script.request(send("c", [{ ...row, Meaning: "Newer", "Last Updated": new Date(8000).toISOString() }])))
    .toMatchObject({ success: true, inserted: 0, updated: 1 });
  expect(script.tables.get("Vocabulary")?.data).toHaveLength(2);
  expect(script.tables.get("Vocabulary")?.data[1][4]).toBe("Newer");
  script.setBusy();
  expect(script.request(payload)).toEqual({ success: false, code: "BUSY" });
});

test("empty research snapshots have one stable tab and immutable content", () => {
  const script = appsScript();
  const first = { ...send("a", []), action: "exportResearchRun" as const, runId: "f028a22b-cd81-414e-bde1-f0a5f1d0fef2", runDate: "20261203" };
  expect(script.request(first)).toMatchObject({ success: true, inserted: 0, updated: 0 });
  expect(script.request({ ...first, exportId: "b".repeat(64) })).toMatchObject({ success: true });
  expect(script.tables.get("Research_20261203_f028a22bcd81")?.data[0]).toEqual([...columns]);
  expect(script.tables.size).toBe(2);
  expect(script.request({ ...first, exportId: "c".repeat(64), records: [row] })).toMatchObject({ success: false, code: "SNAPSHOT_CHANGED" });
});

test("transport sends its secret only in the approved POST and validates responses", async () => {
  const previousFetch = globalThis.fetch;
  const config = { url: "https://script.google.com/macros/s/test/exec", secret };
  const payload = send("d");
  let calls = 0;
  globalThis.fetch = (async (url, options) => {
    calls++;
    if (url === config.url) {
      expect(JSON.parse(String(options?.body)).secret).toBe(secret);
      return new Response(null, { status: 302, headers: { Location: "https://script.googleusercontent.com/macros/echo" } });
    }
    expect(String(url)).toBe("https://script.googleusercontent.com/macros/echo");
    expect(options?.body).toBeUndefined();
    expect(options?.headers).toBeUndefined();
    return Response.json({ success: true, inserted: 1, updated: 0, exportId: payload.exportId,
      url: "https://docs.google.com/spreadsheets/d/id/edit#gid=1" });
  }) as typeof fetch;
  try {
    expect(await sendToSheets(config, payload)).toMatchObject({ inserted: 1 });
    expect(calls).toBe(2);
    globalThis.fetch = (async () => Response.json({ success: false, code: "UNAUTHORIZED" })) as unknown as typeof fetch;
    await expect(sendToSheets(config, payload)).rejects.toThrow("shared secret");
    globalThis.fetch = (async () => new Response(null, { status: 302, headers: { Location: "https://example.com" } })) as unknown as typeof fetch;
    await expect(sendToSheets(config, payload)).rejects.toThrow("deployment and access settings");
  } finally {
    globalThis.fetch = previousFetch;
  }
});
