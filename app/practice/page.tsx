"use client";

import Link from "next/link";
import { ReadError, useRead } from "@/src/components/api";
import { modeLabels, modes, type PracticeOverview } from "@/src/features/practice/contracts";

const descriptions = {
  flashcards: "Recall the meaning and rate how easily you remembered it.",
  meanings: "Pick the definition that matches a word.",
  sentences: "Fill the blank with the word that fits.",
  synonyms: "Choose a synonym that fits the word’s sense.",
};

export default function PracticePage() {
  const result = useRead<PracticeOverview>("/api/practice");
  return <div className="reading">
    <h1>Practice</h1>
    {result.error ? <ReadError error={result.error} reload={result.reload} /> : result.loading
      ? <p role="status">Loading available practice…</p> : result.data && <>
      <p>{result.data.due} {result.data.due === 1 ? "word" : "words"} due for review</p>
      {(result.data.due > 0 || result.data.active.flashcards) && <Link className="button primary"
        href={result.data.active.flashcards ? "/practice/flashcards?session=" + result.data.active.flashcards : "/practice/flashcards"}>
        {result.data.active.flashcards ? "Resume review" : "Start review"}
      </Link>}
      <ul className="practice-modes">{modes.map((mode) => {
        const active = result.data?.active[mode];
        return <li key={mode}>
          <div><h2>{modeLabels[mode]}</h2><p>{descriptions[mode]}</p></div>
          <Link className="button" href={"/practice/" + mode + (active ? "?session=" + active : "")}>
            {active ? "Resume " + modeLabels[mode].toLowerCase() : "Open " + modeLabels[mode].toLowerCase()}
          </Link>
        </li>;
      })}</ul>
    </>}
  </div>;
}
