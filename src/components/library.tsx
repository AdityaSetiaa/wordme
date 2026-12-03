"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CATEGORY_INFO, type CollectedWord } from "@/src/features/vocabulary/catalog";
import { pageSize, type LibraryResult } from "@/src/features/vocabulary/account-types";
import { ReadError, useRead } from "./api";
import { WordFlags } from "./word";
import { ExportButton } from "./export-button";
import { OfflineCopyControls } from "./offline-view";

export function WordRows({ words, from }: { words: CollectedWord[]; from: string }) {
  return <ul className="word-list">{words.map((word) => <li key={word.id}>
    <Link href={{ pathname: "/word/" + word.id, query: { from } }}>
      <span>{word.word}</span><p>{word.definition}</p><small>{word.partOfSpeech}{word.learned ? " · Learned" : ""}</small>
    </Link>
    <WordFlags id={word.id} current={word} compact />
  </li>)}</ul>;
}

const filters = [["all", "All"], ["bookmarked", "Bookmarked"], ["learned", "Learned"], ["learning", "Learning"], ["removed", "Removed"]] as const;

export function Library() {
  const router = useRouter();
  const params = useSearchParams();
  const query = params.get("q") ?? "";
  const filter = params.get("filter") ?? "all";
  const category = params.get("category") ?? "";
  const sort = params.get("sort") ?? "newest";
  const from = "/library" + (params.size ? "?" + params : "");
  const result = useRead<LibraryResult>("/api/collection" + (params.size ? "?" + params : ""), "GET", query ? 200 : 0);
  const found = result.data?.words ?? [];
  const total = result.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = result.data?.page ?? 1;
  function change(key: string, value: string) {
    const next = new URLSearchParams(window.location.search);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    window.history.replaceState(null, "", "/library" + (next.size ? "?" + next : ""));
  }
  return <div className="library">
    <h1>Library</h1>
    {result.data && <><ExportButton scope={{ kind: "library" }} /><OfflineCopyControls /></>}
    {result.data && <p className="metadata">{total} {filter === "all" && !query && !category ? "collected" : "matching words"}</p>}
    <label className="library-search">Search words or meanings
      <input type="search" value={query} maxLength={100} onChange={(event) => change("q", event.target.value)} />
    </label>
    <div className="category-rail" role="group" aria-label="Collection filter">
      {filters.map(([key, label]) => <button type="button" className="chip" key={key}
        aria-pressed={filter === key} onClick={() => change("filter", key === "all" ? "" : key)}>{label}</button>)}
    </div>
    <div className="filters">
      <label>Category<select value={category} onChange={(event) => change("category", event.target.value)}>
        <option value="">All categories</option>
        {Object.entries(CATEGORY_INFO).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
      </select></label>
      <label>Sort<select value={sort} onChange={(event) => change("sort", event.target.value)}>
        <option value="newest">Newest</option><option value="alphabetical">Alphabetical</option><option value="oldest">Oldest</option>
      </select></label>
    </div>
    {result.error ? <ReadError error={result.error} reload={result.reload} /> :
      result.loading ? <p role="status">Loading library…</p> : found.length ? <>
      <WordRows words={found} from={from} />
      {pages > 1 && <div className="word-actions">
        <button className="button" disabled={page === 1} onClick={() => change("page", String(page - 1))}>Previous</button>
        <span>Page {page} of {pages}</span>
        <button className="button" disabled={page === pages} onClick={() => change("page", String(page + 1))}>Next</button>
      </div>}
    </> : params.size ? <>
      <p>No words match these filters.</p><button className="button" onClick={() => router.replace("/library")}>Clear filters</button>
    </> : <><p>Your library is empty. Words you discover will appear here.</p><Link className="button primary" href="/discover">Discover a word</Link></>}
  </div>;
}
