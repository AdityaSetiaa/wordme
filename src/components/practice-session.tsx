"use client";

import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ReadError, refreshVocabulary, requestJson, useRead } from "./api";
import { modeLabels, ratingLabels, ratings, type PracticeFeedback, type PracticeMode, type QuestionView, type SessionView } from "@/src/features/practice/contracts";
import { uuid } from "@/src/features/research/contracts";
import type { Account } from "@/src/features/vocabulary/account-types";

type Graded = { question: QuestionView; feedback: PracticeFeedback; next: SessionView };

const instructions = {
  flashcards: "Recall the meaning, then reveal the answer.",
  meanings: "Which definition matches this word?",
  sentences: "Enter the missing word.",
  synonyms: "Which word is closest in meaning?",
};

export function PracticeSession({ mode }: { mode: PracticeMode }) {
  const router = useRouter();
  const sessionParam = useSearchParams().get("session");
  const account = useRead<Account>("/api/account");
  const stored = useRead<SessionView>(uuid(sessionParam) ? "/api/practice?session=" + sessionParam : null);
  const [latest, setLatest] = useState<SessionView>();
  const [graded, setGraded] = useState<Graded>();
  const [answer, setAnswer] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const exit = useRef<HTMLDialogElement>(null);
  const candidate = latest?.id === sessionParam ? latest : stored.data;
  const session = candidate?.mode === mode ? candidate : undefined;
  const flash = mode === "flashcards";

  const draft = !graded && Boolean(answer || revealed);
  useEffect(() => {
    if (!draft) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [draft]);

  async function start() {
    setBusy(true);
    setError("");
    try {
      const next = await requestJson<SessionView>("/api/practice", "POST", { mode });
      setLatest(next);
      setGraded(undefined);
      setAnswer("");
      setRevealed(false);
      window.history.replaceState(null, "", "/practice/" + mode + "?session=" + next.id);
      refreshVocabulary();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn’t start practice.");
    } finally { setBusy(false); }
  }

  async function submit(input: string) {
    if (!session?.question || busy || graded) return;
    setBusy(true);
    setError("");
    try {
      const result = await requestJson<{ graded: PracticeFeedback; session: SessionView }>("/api/practice", "PATCH",
        { sessionId: session.id, questionId: session.question.id, answer: input });
      setGraded({ question: session.question, feedback: result.graded, next: result.session });
      refreshVocabulary();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn’t save your answer.");
    } finally { setBusy(false); }
  }

  const question = graded?.question ?? session?.question;
  const ongoing = !!question;
  const date = (value: number) => new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium", timeStyle: "short", timeZone: account.data?.timezone,
  }).format(value);

  return <div className={"practice-session" + (ongoing ? " active-practice" : "")}>
    <button className="icon-button" type="button" aria-label="Exit practice" disabled={busy} onClick={() => {
      if (draft) exit.current?.showModal();
      else router.push("/practice");
    }}><X size={22} aria-hidden="true" /></button>

    <h1>{modeLabels[mode]}</h1>
    {account.error ? <ReadError error={account.error} reload={account.reload} /> : stored.error
      ? <ReadError error={stored.error} reload={stored.reload} /> : ongoing && session ? <>
      <p className="metadata">{Math.min(session.total, session.answered + 1)} / {session.total}</p>
      <progress className="study-progress" aria-label="Session progress" value={graded ? graded.next.answered : session.answered} max={session.total} />
      <section className="word-card practice-task">
        <p>{instructions[mode]}</p>
        <h2 className={mode === "sentences" ? "definition" : "word-hero"}>{question.prompt}</h2>
        {!flash && question.exampleGenerated && <p className="metadata">AI-generated example</p>}
        {question.pos && <p className="metadata">{question.pos}{question.pronunciation ? " · " + question.pronunciation : ""}</p>}
        {flash && (revealed || graded) && <><p className="definition">{question.definition}</p>
          {question.example && <blockquote>{question.example}</blockquote>}
          {question.exampleGenerated && <p className="metadata">AI-generated example</p>}</>}
        {!graded && (flash ? revealed ? <div className="word-actions" role="group" aria-label="Recall rating">
          {ratings.map((rating) => <button className="button" type="button" key={rating} disabled={busy}
            onClick={() => submit(rating)}>{ratingLabels[rating]}</button>)}
        </div> : <button className="button primary" disabled={busy} type="button" onClick={() => setRevealed(true)}>Reveal meaning</button> :
          <form onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void submit(answer); }}>
            {question.options ? <fieldset disabled={busy}>
              <legend>Choose one answer</legend>
              {question.options.map((option) => <label className="practice-option" key={option.id}>
                <input type="radio" name="answer" checked={answer === option.id} onChange={() => setAnswer(option.id)} />{option.text}
              </label>)}
            </fieldset> : <label className="standalone-field">Missing word
              <input value={answer} maxLength={100} onChange={(event) => setAnswer(event.target.value)} disabled={busy} autoComplete="off" />
            </label>}
            <button className="button primary discover-button" disabled={busy || !answer.trim()}>Submit answer</button>
          </form>)}
        {graded && <div className="practice-feedback" role="status">
          {graded.feedback.correct !== undefined && <p><strong>{graded.feedback.correct ? "Correct" : "Incorrect"}</strong>
            {!graded.feedback.correct && graded.feedback.answer ? " · " + graded.feedback.answer : ""}</p>}
          {(!flash || !graded.feedback.rating) && <p>{graded.feedback.explanation}</p>}
          {graded.feedback.dueAt && <p>Next review {date(graded.feedback.dueAt)}</p>}
          <button className="button primary" type="button" onClick={() => {
            setLatest(graded.next);
            setGraded(undefined);
            setRevealed(false);
            setAnswer("");
          }}>{graded.next.complete ? "See session summary" : "Next question"}</button>
        </div>}
      </section>
    </> : session?.complete ? <section className="word-card">
      <h2>Session complete</h2>
      <p>{flash ? `${session.answered} cards reviewed` : `${session.correct} of ${session.objective} correct`}</p>
      {session.dueAt && <p>Next review {date(session.dueAt)}</p>}
      <div className="word-actions"><Link className="button primary" href="/practice">Finish</Link>
        <button className="button" type="button" disabled={busy} onClick={start}>Practice again</button></div>
    </section> : stored.loading || account.loading ? <p role="status">Loading practice…</p> : <>
      <p>{instructions[mode]}</p>
      <button className="button primary" type="button" disabled={busy} onClick={start}>{busy ? "Preparing practice…" : "Start session"}</button>
    </>}
    {error && <p className="notice" role="alert">{error}</p>}

    <dialog ref={exit} aria-labelledby="exit-title">
      <h2 id="exit-title">Leave this question?</h2>
      <p>Your submitted answers are saved. This question will reset when you return.</p>
      <div className="word-actions">
        <button type="button" className="button" onClick={() => exit.current?.close()}>Keep practicing</button>
        <button type="button" className="button" onClick={() => { exit.current?.close(); router.push("/practice"); }}>Leave practice</button>
      </div>
    </dialog>
  </div>;
}
