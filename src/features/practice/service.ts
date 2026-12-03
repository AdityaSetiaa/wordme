import { createHash, randomUUID } from "node:crypto";
import { MongoServerError, type Document, type ObjectId } from "mongodb";
import { wordOutput } from "../vocabulary/word-policy";
import { database } from "../../lib/db";
import { normalizeWord, type Word } from "../vocabulary/catalog";
import { getDailyGoal, localDay, timezone, vocabularyCollections } from "../vocabulary/repository";
import { type PracticeFeedback, type PracticeMode, type PracticeOverview, type PracticeStats, type QuestionView, type Recall, type SessionView, validRecall } from "./contracts";
import { makeQuestion, shuffled } from "./questions";
import { initialCard, scheduleReview, schedulerVersion } from "./scheduler";

type Review = {
  _id: string; ownerId: string; wordId: string; senseId: string; membershipId: ObjectId;
  dueAt: number; version: number; schedulerVersion: string; state: ReturnType<typeof initialCard>; lastEventId?: string;
};
type Question = {
  view: QuestionView; membershipId: ObjectId; wordId: string; senseId: string;
  cardId?: string; cardVersion?: number; answer?: string; answerLabel?: string; explanation: string;
};
type Session = {
  _id: string; ownerId: string; mode: PracticeMode; questions: Question[]; complete: boolean; createdAt: number;
};
type Event = {
  _id: string; ownerId: string; sessionId: string; questionId: string; membershipId: ObjectId;
  wordId: string; senseId: string; mode: PracticeMode; state: "pending" | "complete" | "stale";
  answer: string; occurredAt: number; correct?: boolean; rating?: Recall; dueAt?: number;
};
type Candidate = {
  _id: ObjectId; wordId: string; firstSeenAt: number; word: Word & { _id: string };
  dueAt: number; review?: Review;
};

const MAX_DAILY_REVIEWS = 20;
const SESSION_SIZE = 10;
const data = () => ({
  reviews: database().collection<Review>("vocab_review_cards"),
  sessions: database().collection<Session>("vocab_practice_sessions"),
  events: database().collection<Event>("vocab_practice_events"),
});
const duplicate = (error: unknown) => error instanceof MongoServerError && error.code === 11000;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

let setup: Promise<unknown> | undefined;
async function ready() {
  const { reviews, sessions, events } = data();
  setup ??= Promise.all([
    reviews.createIndex({ ownerId: 1, wordId: 1, senseId: 1 }),
    reviews.createIndex({ ownerId: 1, membershipId: 1, senseId: 1 }, { unique: true }),
    reviews.createIndex({ ownerId: 1, dueAt: 1 }),
    sessions.createIndex({ ownerId: 1, mode: 1, complete: 1 }, { unique: true, partialFilterExpression: { complete: false } }),
    events.createIndex({ ownerId: 1, occurredAt: -1 }),
    events.createIndex({ ownerId: 1, sessionId: 1 }),
  ]).catch((error) => { setup = undefined; throw error; });
  await setup;
  return { reviews, sessions, events };
}

function studyCandidates(ownerId: string, due?: number): Document[] {
  const pipeline: Document[] = [
    { $match: { ownerId, removedAt: null } },
    { $lookup: { from: "vocab_words", localField: "wordId", foreignField: "_id", as: "word" } },
    { $unwind: "$word" },
  ];
  if (due === undefined) return pipeline;
  return [...pipeline,
    { $lookup: { from: "vocab_review_cards", localField: "_id", foreignField: "membershipId",
      let: { sense: "$word.senseId" }, pipeline: [{ $match: { ownerId, $expr: { $eq: ["$senseId", "$$sense"] } } }], as: "cards" } },
    { $set: { review: { $first: "$cards" }, dueAt: { $ifNull: [{ $first: "$cards.dueAt" }, "$firstSeenAt"] } } },
    { $match: { dueAt: { $lte: due } } },
  ];
}

async function ensureCard(ownerId: string, candidate: Candidate, now: number) {
  if (candidate.review) return candidate.review;
  const { reviews } = await ready();
  const word = candidate.word;
  const _id = hash(JSON.stringify([ownerId, candidate._id.toHexString(), word.id, word.senseId]));
  const card: Review = { _id, ownerId, wordId: word.id, senseId: word.senseId, membershipId: candidate._id,
    dueAt: now, version: 0, schedulerVersion, state: initialCard(now) };
  try {
    await reviews.updateOne({ _id, ownerId }, { $setOnInsert: card }, { upsert: true });
  } catch (error) {
    if (!duplicate(error)) throw error;
  }
  return (await reviews.findOne({ _id, ownerId }))!;
}

function eventHistory(ownerId: string): Document[] {
  return [
    { $match: { ownerId, state: "complete" } },
    { $lookup: { from: "vocab_user_words", localField: "membershipId", foreignField: "_id", as: "membership" } },
    { $match: { "membership.ownerId": ownerId } },
  ];
}

export async function practiceOverview(ownerId: string, now = Date.now()): Promise<PracticeOverview> {
  const { sessions } = await ready();
  const { progress } = vocabularyCollections();
  const [count, current] = await Promise.all([
    progress.aggregate<{ total: number }>([...studyCandidates(ownerId, now), { $count: "total" }]).next(),
    sessions.find({ ownerId, complete: false }).project({ mode: 1 }).toArray(),
  ]);
  return { due: count?.total ?? 0, active: Object.fromEntries(current.map((session) => [session.mode, session._id])) };
}

export async function practiceStats(ownerId: string, now = Date.now()): Promise<PracticeStats> {
  const { events } = await ready();
  const { progress } = vocabularyCollections();
  const zone = timezone();
  const local = localDay(now, zone);
  const [overview, learningGoal, accuracy, dates, distribution] = await Promise.all([
    practiceOverview(ownerId, now), getDailyGoal(ownerId),
    events.aggregate<{ total: number; correct: number }>([
      ...eventHistory(ownerId),
      { $match: { mode: { $ne: "flashcards" } } },
      { $group: { _id: null, total: { $sum: 1 }, correct: { $sum: { $cond: ["$correct", 1, 0] } } } },
    ]).next(),
    progress.aggregate<{ _id: string; count: number }>([
      { $match: { ownerId } },
      { $group: { _id: { $dateToString: { date: { $toDate: "$firstSeenAt" }, format: "%Y-%m-%d", timezone: zone } },
        count: { $sum: 1 } } },
    ]).toArray(),
    progress.aggregate<{ categories: PracticeStats["categories"]; difficulties: PracticeStats["difficulties"] }>([
      ...studyCandidates(ownerId),
      { $facet: {
        categories: [
          { $project: { category: { $ifNull: ["$word.categories", "$discoveryCategories"] } } }, { $unwind: "$category" },
          { $group: { _id: "$category", count: { $sum: 1 } } }, { $project: { _id: 0, id: "$_id", count: 1 } },
        ],
        difficulties: [
          { $match: { "word.tier": { $type: "string" } } }, { $group: { _id: "$word.tier", count: { $sum: 1 } } },
          { $project: { _id: 0, id: "$_id", count: 1 } },
        ],
      } },
    ]).next(),
  ]);
  const days = new Map(dates.map((item) => [item._id, item.count]));
  const midnight = Date.parse(local + "T00:00:00.000Z");
  const dayKey = (time: number) => new Date(time).toISOString().slice(0, 10);
  const activity = Array.from({ length: 30 }, (_, index) => {
    const date = dayKey(midnight - (29 - index) * 86_400_000);
    return { date, count: days.get(date) ?? 0 };
  });
  let streak = 0;
  let cursor = midnight - (days.has(local) ? 0 : 86_400_000);
  for (; days.has(dayKey(cursor)); cursor -= 86_400_000) streak++;
  return { due: overview.due, accuracy: { total: accuracy?.total ?? 0, correct: accuracy?.correct ?? 0 }, streak, goal: learningGoal,
    activity, categories: distribution?.categories ?? [], difficulties: distribution?.difficulties ?? [] };
}

async function reviewsToday(ownerId: string, now: number) {
  const { events } = await ready();
  const zone = timezone();
  return (await events.aggregate<{ total: number }>([
    ...eventHistory(ownerId),
    { $match: { mode: "flashcards", occurredAt: { $gte: now - 27 * 60 * 60 * 1000 },
      $expr: { $eq: [{ $dateToString: { date: { $toDate: "$occurredAt" }, format: "%Y-%m-%d", timezone: zone } }, localDay(now, zone)] } } },
    { $count: "total" },
  ]).next())?.total ?? 0;
}

export class PracticeProblem extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

async function view(session: Session): Promise<SessionView> {
  const { events, sessions } = await ready();
  const { progress } = vocabularyCollections();
  const [active, graded] = await Promise.all([
    progress.find({ ownerId: session.ownerId, removedAt: null, _id: { $in: session.questions.map((question) => question.membershipId) } })
      .project({ _id: 1 }).toArray(),
    events.find({ ownerId: session.ownerId, sessionId: session._id, state: { $in: ["complete", "stale"] } }).toArray(),
  ]);
  const eligible = new Set(active.map((item) => item._id.toHexString()));
  const answered = new Set(graded.map((event) => event.questionId));
  const question = session.complete ? undefined : session.questions.find((item) => (
    eligible.has(item.membershipId.toHexString()) && !answered.has(item.view.id)
  ));
  if (!question && !session.complete) await sessions.updateOne({ _id: session._id, ownerId: session.ownerId }, { $set: { complete: true } });
  const recorded = graded.filter((event) => event.state === "complete");
  const objective = recorded.filter((event) => event.mode !== "flashcards");
  const future = recorded.flatMap((event) => event.dueAt === undefined ? [] : [event.dueAt]);
  return { id: session._id, mode: session.mode, total: session.questions.filter((item) =>
      eligible.has(item.membershipId.toHexString()) || answered.has(item.view.id)).length,
    answered: recorded.length, correct: objective.filter((event) => event.correct).length, objective: objective.length,
    question: question?.view ?? null, complete: !question, dueAt: future.length ? Math.min(...future) : undefined };
}

async function scopedSession(ownerId: string, id: string) {
  const { sessions } = await ready();
  const session = await sessions.findOne({ _id: id, ownerId });
  if (!session) throw new PracticeProblem(404, "Practice session unavailable.");
  return session;
}

export async function getSession(ownerId: string, id: string) {
  return view(await scopedSession(ownerId, id));
}

export async function startSession(ownerId: string, mode: PracticeMode, now = Date.now()) {
  const { sessions } = await ready();
  const existing = await sessions.findOne({ ownerId, mode, complete: false });
  if (existing) {
    const current = await view(existing);
    if (!current.complete) return current;
  }
  const { progress } = vocabularyCollections();
  const size = mode === "flashcards" ? Math.min(SESSION_SIZE, MAX_DAILY_REVIEWS - await reviewsToday(ownerId, now)) : SESSION_SIZE;
  if (size <= 0) throw new PracticeProblem(409, "You reached your daily flashcard limit.");
  const filter = studyCandidates(ownerId, mode === "flashcards" ? now : undefined);
  if (mode === "flashcards") filter.push({ $sort: { dueAt: 1, firstSeenAt: 1, _id: 1 } }, { $limit: size });
  else filter.push({ $sort: { firstSeenAt: -1, _id: 1 } }, { $limit: 500 });
  const candidates = await progress.aggregate<Candidate>(filter).toArray();
  const words = candidates.map(({ word }) => wordOutput(word));
  const questions: Question[] = [];
  for (const candidate of mode === "flashcards" ? candidates : shuffled(candidates)) {
    const { word } = candidate;
    const next = makeQuestion(mode, wordOutput(word), words);
    if (!next) continue;
    const card = mode === "flashcards" ? await ensureCard(ownerId, candidate, now) : undefined;
    questions.push({ ...next, membershipId: candidate._id, wordId: word.id, senseId: word.senseId,
      cardId: card?._id, cardVersion: card?.version });
    if (questions.length >= size) break;
  }
  if (!questions.length) throw new PracticeProblem(409, mode === "flashcards" ? "No flashcards are due." : "Your library doesn’t have enough suitable words for this exercise.");
  const session = { _id: randomUUID(), ownerId, mode, questions, complete: false, createdAt: now };
  try {
    await sessions.insertOne(session);
  } catch (error) {
    if (!duplicate(error)) throw error;
    const winner = await sessions.findOne({ ownerId, mode, complete: false });
    if (winner) return view(winner);
    throw new PracticeProblem(409, "The practice session changed. Try again.");
  }
  return view(session);
}

async function applyReview(event: Event, question: Question) {
  const { events, reviews } = await ready();
  const id = { _id: event._id, ownerId: event.ownerId };
  const cardFilter = { _id: question.cardId, ownerId: event.ownerId, membershipId: question.membershipId };
  const card = await reviews.findOne(cardFilter);
  async function finish(dueAt: number) {
    await events.updateOne({ ...id, state: "pending" }, { $set: { state: "complete", dueAt } });
  }
  if (card?.lastEventId === event._id) return finish(card.dueAt);

  if (!card || card.version !== question.cardVersion || card.schedulerVersion !== schedulerVersion) {
    await events.updateOne({ ...id, state: "pending" }, { $set: { state: "stale" } });
    return;
  }
  if (card.lastEventId) {
    // Reconcile a prior event before advancing the card, so its retry can never advance the card again.
    await events.updateOne({ ownerId: event.ownerId, _id: card.lastEventId, state: "pending" }, {
      $set: { state: "complete", dueAt: card.dueAt },
    });
  }
  const state = scheduleReview(card.state, event.rating!, event.occurredAt);
  const applied = await reviews.updateOne({ ...cardFilter, version: card.version }, {
    $set: { state, dueAt: state.due, lastEventId: event._id }, $inc: { version: 1 },
  });
  if (applied.matchedCount) return finish(state.due);
  const latest = await reviews.findOne(cardFilter);
  if (latest?.lastEventId === event._id) return finish(latest.dueAt);
  await events.updateOne({ ...id, state: "pending" }, { $set: { state: "stale" } });
}

export async function gradeSession(ownerId: string, sessionId: string, questionId: string, response: string, now = Date.now()) {
  const session = await scopedSession(ownerId, sessionId);
  const question = session.questions.find((question) => question.view.id === questionId);
  if (!question) throw new PracticeProblem(404, "Question unavailable.");
  const { events } = await ready();
  const { progress } = vocabularyCollections();
  const filter = { ownerId, _id: hash(sessionId + ":" + questionId) };
  const mode = session.mode;
  const answer = mode === "sentences" ? normalizeWord(response) : response;
  if ((mode === "flashcards" && !validRecall(answer)) || !answer ||
      (question.view.options && !question.view.options.some((option) => option.id === answer))) throw new PracticeProblem(400, "Choose a valid answer.");
  let event = await events.findOne(filter);
  if (!event) {
    if (session.complete || !await progress.findOne({ _id: question.membershipId, ownerId, removedAt: null }, { projection: { _id: 1 } })) {
      throw new PracticeProblem(409, "This question is no longer active.");
    }
    event = { ...filter, sessionId, questionId, answer, membershipId: question.membershipId, wordId: question.wordId,
      senseId: question.senseId, mode, occurredAt: now,
      state: mode === "flashcards" ? "pending" : "complete",
      correct: mode !== "flashcards" ? answer === question.answer : undefined, rating: validRecall(answer) && mode === "flashcards" ? answer : undefined };
    try {
      await events.insertOne(event);
    } catch (error) {
      if (!duplicate(error)) throw error;
      event = (await events.findOne(filter))!;
    }
  }
  if (event.answer !== answer) throw new PracticeProblem(409, "This question was already answered.");
  if (event.state === "pending") {
    await applyReview(event, question);
    event = (await events.findOne(filter))!;
  }
  const graded: PracticeFeedback = {
    questionId, explanation: event.state === "stale" ? "This card was already rescheduled in another session." : question.explanation,
    correct: event.correct, answer: question.answerLabel, rating: event.state === "complete" ? event.rating : undefined, dueAt: event.dueAt,
  };
  return { graded, session: await view(session) };
}
