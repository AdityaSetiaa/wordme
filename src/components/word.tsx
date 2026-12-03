"use client";

import Link from "next/link";
import { Bookmark, Check, Volume2, VolumeX } from "lucide-react";
import { useRef, useState } from "react";
import { CATEGORY_INFO, classLine, DIFFICULTY_INFO, type CollectedWord, type SourceRef, type Word } from "@/src/features/vocabulary/catalog";
import { refreshVocabulary, requestJson } from "./api";

const sources: Record<SourceRef["provider"], string> = {
  wordnet: "Open English WordNet",
  dictionary: "Free Dictionary API",
  wiktionary: "English Wiktionary",
  datamuse: "Datamuse",
  commons: "Wikimedia Commons",
  kaikki: "Kaikki",
  tatoeba: "Tatoeba",
};

export function SourceLink({ source }: { source: SourceRef }) {
  return <a href={source.url} target="_blank" rel="noreferrer">{sources[source.provider]}{source.attribution ? " · " + source.attribution : ""}{source.license ? " · " + source.license : ""}</a>;
}

export function WordFlags({ id, current, learned = false, compact = false }: {
  id: string; current?: CollectedWord | null; learned?: boolean; compact?: boolean;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (current?.removedAt != null) return null;
  async function change(operation: "favorite" | "learned" | "save", value?: boolean) {
    setBusy(true);
    try {
      await requestJson("/api/collection", "PATCH", { id, operation, value });
      refreshVocabulary();
      setError("");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn’t update the word.");
    } finally {
      setBusy(false);
    }
  }
  return <div className="word-actions">
    <button type="button" className={compact ? "icon-button" : "button"} aria-pressed={!!current?.isFavorite}
      aria-label={current?.isFavorite ? "Remove bookmark" : "Bookmark"} onClick={() => change("favorite", !current?.isFavorite)} disabled={busy}>
      <Bookmark size={19} aria-hidden="true" fill={current?.isFavorite ? "currentColor" : "none"} />
      {!compact && (current?.isFavorite ? "Bookmarked" : "Bookmark")}
    </button>
    {!current && !compact && <button type="button" className="button" disabled={busy}
      onClick={() => change("save")}>Save word</button>}
    {learned && <button type="button" className="button primary" aria-pressed={!!current?.learned}
      onClick={() => change("learned", !current?.learned)} disabled={busy}>
      <Check size={19} aria-hidden="true" />{current?.learned ? "Unmark learned" : "Mark learned"}
    </button>}
    {error && <span role="alert">{error}</span>}
  </div>;
}

function Pronunciation({ word }: { word: Word }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  async function toggle() {
    const element = audio.current;
    if (!element) return;
    if (playing) {
      element.pause();
      element.currentTime = 0;
    } else {
      try {
        setUnavailable(false);
        await element.play();
      } catch {
        setUnavailable(true);
      }
    }
  }
  if (!word.pronunciation && !word.audioUrl) return null;
  return <div className="pronunciation">
    {word.pronunciation && <span>{word.pronunciation}</span>}
    {word.audioUrl && <>
      <button className="icon-button" type="button" onClick={toggle} aria-label={playing ? "Stop pronunciation" : "Play pronunciation"}>
        {playing ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
      </button>
      <audio ref={audio} src={word.audioUrl} preload="none" onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onError={() => setUnavailable(true)} />
      {unavailable && <span role="status">Audio unavailable</span>}
    </>}
  </div>;
}

function EnrichedSense({ word }: { word: Word }) {
  const { enrichment } = word;
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function generate() {
    setPending(true);
    setMessage("");
    try {
      await requestJson("/api/enrich", "POST", { id: word.id, refresh: !!enrichment });
      refreshVocabulary();
      setMessage("Explanation updated.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Couldn’t generate an explanation.");
    } finally {
      setPending(false);
    }
  }
  return <>
    <Explanation word={word} />
    <button className="button" type="button" disabled={pending} onClick={generate}>
      {pending ? "Preparing explanation…" : enrichment ? "Refresh AI explanation" : "Explain this sense with AI"}
    </button>
    {message && <p role="status" className="metadata">{message}</p>}
  </>;
}

function Explanation({ word }: { word: Word }) {
  const data = word.enrichment;
  if (!data) return null;
  return <section aria-label="AI explanation">
    {data.explanation && <><h2>Understanding</h2><p>{data.explanation}</p></>}
    {data.example && !word.example && <><h2>In context</h2><blockquote>{data.example}</blockquote><p className="metadata">AI-generated example</p></>}
    {(data.usage || data.connotation) && <><h2>Usage and connotation</h2>{data.usage && <p>{data.usage}</p>}{data.connotation && <p>{data.connotation}</p>}</>}
    {Object.keys(data.nuances).length > 0 && <><h2>Nuance</h2><dl>
      {Object.entries(data.nuances).map(([term, meaning]) => <div key={term}><dt><strong>{term}</strong></dt><dd>{meaning}</dd></div>)}
    </dl></>}
    <p className="metadata">AI-generated explanation · {data.model}</p>
  </section>;
}

export function WordContent({ word, current, detail = false, back = "/discover", readOnly = false, showAudio = true }: {
  word: Word; current?: CollectedWord | null; detail?: boolean; back?: string; readOnly?: boolean; showAudio?: boolean;
}) {
  const classifications = classLine(word);
  if (word.tier && !classifications.includes(DIFFICULTY_INFO[word.tier].label)) {
    classifications.unshift(DIFFICULTY_INFO[word.tier].label);
  }
  const metadata = [word.partOfSpeech, ...classifications].filter(Boolean).join(" · ");
  return <article className={detail ? "word-detail" : "word-card"}>
    <div className="word-top">
      <div>
        <p className="eyebrow">{word.discoveryCategories.map((category) => CATEGORY_INFO[category].label).join(" · ")}</p>
        {detail ? <h1 className="word-hero">{word.word}</h1> : <h2 className="word-hero">{word.word}</h2>}
      </div>
      {detail && !readOnly && <WordFlags id={word.id} current={current} compact />}
    </div>
    <p className="metadata">{metadata}</p>
    <Pronunciation word={showAudio ? word : { ...word, audioUrl: undefined }} />
    {detail && <h2>Definition</h2>}
    <p className="definition">{word.definition}</p>
    {word.example && <>
      {detail && <h2>In context</h2>}
      {detail && word.examples?.length ? word.examples.map(({ text, source }) =>
        <div key={text}><blockquote>{text}</blockquote><p className="metadata"><SourceLink source={source} /></p></div>) :
        <blockquote>{word.example}</blockquote>}
    </>}
    {detail ? <>
      {readOnly ? <Explanation word={word} /> : <EnrichedSense word={word} />}
      {!!word.descriptors?.length && <section><h2>Usage</h2><p>{word.descriptors.join(", ")}</p></section>}
      {(word.synonyms.length > 0 || word.antonyms.length > 0 || !!word.relatedWords?.length) &&
        <section><h2>Related words</h2>
          {word.synonyms.length > 0 && <p><strong>Synonyms</strong> {word.synonyms.join(", ")}</p>}
          {word.antonyms.length > 0 && <p><strong>Antonyms</strong> {word.antonyms.join(", ")}</p>}
          {!!word.relatedWords?.length && <p><strong>Related</strong> {word.relatedWords.join(", ")}</p>}
        </section>}
      {!!word.wordAssociations?.length && <section><h2>Similar words</h2><p>{word.wordAssociations.join(", ")}</p>
        <p className="metadata">Word-level suggestions · {word.associationSource && <SourceLink source={word.associationSource} />}</p>
      </section>}
      {word.etymology && <section><h2>Origin</h2><p>{word.etymology}</p>
        {word.etymologySource && <p className="metadata"><SourceLink source={word.etymologySource} /></p>}</section>}
      {!!word.otherSenses?.length && <details><summary>Other senses</summary><ol>
        {word.otherSenses.map((sense) => <li key={sense.id ?? sense.definition}>
          <span className="metadata">{sense.partOfSpeech}</span> <p>{sense.definition}</p>
          {sense.example && <blockquote>{sense.example}</blockquote>}
          <div className="metadata"><SourceLink source={sense.source} /></div>
        </li>)}
      </ol></details>}
      <section><h2>Sources</h2><ul className="source-list">
        <li>Definition{word.example ? " and example" : ""} · <SourceLink source={word.source} /></li>
        {word.pronunciationSource && <li>Pronunciation · <SourceLink source={word.pronunciationSource} /></li>}
        {word.audioSource && <li>Audio · <SourceLink source={word.audioSource} /></li>}
        {word.relationsSource && word.source.provider !== "wordnet" && <li>Lexical relations · <SourceLink source={word.relationsSource} /></li>}
      </ul></section>
      {!readOnly && <WordFlags id={word.id} current={current} learned />}
    </> : <>
      <div className="metadata"><SourceLink source={word.source} /></div>
      <div className="card-footer">
        <WordFlags id={word.id} current={current} />
        <Link href={{ pathname: "/word/" + word.id, query: { from: back } }}>Full word details</Link>
      </div>
    </>}
  </article>;
}
