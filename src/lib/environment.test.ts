import { expect, test } from "bun:test";
import { dictionaryEndpoint, datamuseKey, vocabularyDefaults } from "./environment";
import { fetchProvider, publicAddress } from "./provider-http";
import { lookupWord } from "../features/vocabulary/providers";

test("new endpoint settings win over legacy aliases and disabled providers never fetch", async () => {
  const original = { ...process.env };
  const oldFetch = globalThis.fetch;
  try {
    process.env.DATAMUSE_API = "legacy-key";
    delete process.env.DATAMUSE_API_KEY;
    expect(datamuseKey()).toBe("legacy-key");
    process.env.DATAMUSE_API_KEY = "configured-key";
    expect(datamuseKey()).toBe("configured-key");
    process.env.FREE_DICTIONARY_API = "https://api.dictionaryapi.dev/legacy/";
    process.env.FREE_DICTIONARY_API_URL = "https://api.dictionaryapi.dev/current/";
    expect(dictionaryEndpoint()?.pathname).toBe("/current/");
    process.env.VOCAB_INCLUDE_ETYMology = "false";
    expect(vocabularyDefaults().etymology).toBe(false);
    process.env.VOCAB_INCLUDE_ETYMOLOGY = "true";
    expect(vocabularyDefaults().etymology).toBe(true);
    process.env.VOCAB_WORDS_PER_RUN = "10";
    expect(vocabularyDefaults().wordsPerRun).toBe(10);
    process.env.ENABLE_FREE_DICTIONARY = process.env.ENABLE_DATAMUSE = process.env.ENABLE_WIKTIONARY = "false";
    globalThis.fetch = (async () => { throw new Error("Disabled provider was called"); }) as unknown as typeof fetch;
    expect(await lookupWord({ id: "taciturn", definitions: [] }, "general")).toMatchObject({ source: { provider: "wordnet" } });
    process.env.ENABLE_WORDNET = "false";
    expect(await lookupWord({ id: "taciturn", definitions: [] }, "general")).toBe("missing");
  } finally {
    globalThis.fetch = oldFetch;
    for (const key of Object.keys(process.env)) {
      if (!(key in original)) delete process.env[key];
    }
    Object.assign(process.env, original);
  }
});

test("provider requests block IP literals and unapproved hosts", async () => {
  expect(publicAddress("10.42.0.3")).toBe(false);
  expect(publicAddress("::ffff:127.0.0.1")).toBe(false);
  expect(publicAddress("2001:4860:4860::8888")).toBe(true);
  await expect(fetchProvider(new URL("https://127.0.0.1/words"), 100)).rejects.toThrow("not allowed");
  await expect(fetchProvider(new URL("https://example.com/words"), 100)).rejects.toThrow("not allowed");
});
