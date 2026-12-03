"use client";

import Link from "next/link";
import { useState } from "react";
import type { PracticeStats } from "@/src/features/practice/contracts";
import type { Account, WordView } from "@/src/features/vocabulary/account-types";
import { WordRows } from "./library";
import { WordContent } from "./word";
import { CATEGORY_INFO, DIFFICULTY_INFO, isDifficulty, isDiscoveryCategory } from "@/src/features/vocabulary/catalog";
import { ReadError, useRead } from "./api";
import { useStudySuggestions } from "@/src/features/vocabulary/local-progress";

export function Activity({ progress = false }: { progress?: boolean }) {
  const account = useRead<Account>("/api/account");
  const daily = useRead<{ view: WordView | null }>(!progress && account.data ? "/api/daily" : null, "POST");
  const stats = useRead<PracticeStats>(account.data ? "/api/practice?stats=1" : null);
  const data = account.data;
  const suggestions = useStudySuggestions();
  const day = data && new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeZone: data.timezone }).format(data.asOf);
  const preview = daily.data?.view;
  const counts = new Map(stats.data?.categories.map(({ id, count }) => [id, count]));
  const suggestion = data?.settings.enabled.filter((id) => id !== "general" && !CATEGORY_INFO[id].sensitive)
    .sort((a, b) => (counts.get(a) ?? 0) - (counts.get(b) ?? 0))[0];
  return <div className="reading">
    {!progress && <p className="eyebrow">{day ?? "Today"}</p>}
    <h1>{progress ? "Progress" : "A word at a time."}</h1>
    {account.error ? <ReadError error={account.error} reload={account.reload} /> :
      account.loading ? <p role="status">Loading your vocabulary…</p> : data && <>
      {!progress && <section aria-labelledby="daily-heading">
        <h2 id="daily-heading">Word of the day</h2>
        {preview ? <WordContent key={preview.word.id} word={preview.word} current={preview.collected} back="/" /> :
          daily.loading ? <p role="status">Finding today’s word…</p> :
          daily.error ? <ReadError error={daily.error} reload={daily.reload} /> :
          <><p>Today’s word is unavailable.</p><Link className="button primary" href="/discover">Discover a word</Link></>}
      </section>}
      <dl className="stats">
        <div><dt>Collected</dt><dd>{data.counts.collected}</dd></div>
        <div><dt>Learned</dt><dd>{data.counts.learned}</dd></div>
        <div><dt>Discovered today</dt><dd>{data.counts.today}</dd></div>
      </dl>
      {stats.data && <section className="setting-section">
        <h2>{progress ? "Learning activity" : "Daily learning"}</h2>
        <p>Daily goal · {data.counts.today} of {stats.data.goal} words</p>
        <progress className="study-progress" aria-label="Daily word goal" value={Math.min(data.counts.today, stats.data.goal)} max={stats.data.goal} />
        <p>{stats.data.due} {stats.data.due === 1 ? "word" : "words"} due for review</p>
        {progress ? <>
          <p>{stats.data.streak} {stats.data.streak === 1 ? "day" : "days"} in your discovery streak</p>
          <p>{stats.data.accuracy.total ? `${Math.round(stats.data.accuracy.correct / stats.data.accuracy.total * 100)}% quiz accuracy (${stats.data.accuracy.correct} of ${stats.data.accuracy.total})` : "No graded quiz attempts yet."}</p>
          <ActivityHistory stats={stats.data} />
        </> : stats.data.due > 0 && <Link className="button primary" href="/practice/flashcards">Start review</Link>}
      </section>}
      {!progress && <>
        {suggestions && stats.data && <section className="setting-section">
          <h2>Suggested study</h2>
          {stats.data.due > 0 ? <p>Review the words that are due today. <Link href="/practice">Open practice</Link></p>
            : suggestion ? <p>Explore {CATEGORY_INFO[suggestion].label.toLowerCase()} vocabulary, one of your least represented enabled categories.{" "}
              <Link href={"/discover?category=" + suggestion}>Discover words</Link></p>
            : <p>Add a new word to your library. <Link href="/discover">Open Discover</Link></p>}
        </section>}
        <h2>Recently discovered</h2>
        {data.recent.length ? <WordRows words={data.recent} from="/" /> : <p>Words you discover will appear here.</p>}
        <div className="word-actions"><Link className="back" href="/progress">View progress</Link><Link className="back" href="/discover">Discover a word</Link></div>
      </>}
    </>}
  </div>;
}


function ActivityHistory({ stats }: { stats: PracticeStats }) {
  const [days, setDays] = useState(7);
  const range = stats.activity.slice(-days);
  const max = Math.max(1, ...range.map(({ count }) => count));
  const dates = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
  const categories = [...stats.categories].sort((a, b) => b.count - a.count);
  const difficulties = [...stats.difficulties].sort((a, b) => b.count - a.count);
  return <>
    <h3 className="chart-title">Vocabulary growth</h3>
    <label className="standalone-field">Timeframe<select value={days} onChange={(event) => setDays(Number(event.target.value))}>
      <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option>
    </select></label>
    {range.some(({ count }) => count > 0) ? <>
      <div className="activity-chart" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${days}, minmax(0, 1fr))` }}>
        {range.map(({ date, count }) => <div key={date} title={dates.format(new Date(date)) + " · " + count + " words"}>
          <span style={{ height: Math.max(2, count / max * 100) + "%" }} />
        </div>)}
      </div>
      <div className="chart-dates metadata" aria-hidden="true">
        <span>{range[0] && dates.format(new Date(range[0].date))}</span>
        <span>{range.at(-1) && dates.format(new Date(range.at(-1)!.date))}</span>
      </div>
      <details><summary>Daily counts</summary>
        <table className="activity-table"><thead><tr><th scope="col">Date</th><th scope="col">Words discovered</th></tr></thead>
          <tbody>{range.map(({ date, count }) => <tr key={date}><td>{dates.format(new Date(date))}</td><td>{count}</td></tr>)}</tbody>
        </table>
      </details>
    </> : <p>No discoveries in this timeframe.</p>}
    {categories.length > 0 && <>
      <h3 className="chart-title">Categories</h3><p className="metadata">Words can appear in multiple categories.</p>
      <dl className="distribution">{categories.map(({ id, count }) => isDiscoveryCategory(id) &&
        <div key={id}><dt>{CATEGORY_INFO[id].label}</dt><dd>{count}</dd></div>)}</dl>
    </>}
    {difficulties.length > 0 && <>
      <h3 className="chart-title">Difficulty</h3>
      <dl className="distribution">{difficulties.map(({ id, count }) => isDifficulty(id) &&
        <div key={id}><dt>{DIFFICULTY_INFO[id].label}</dt><dd>{count}</dd></div>)}</dl>
    </>}
  </>;
}
