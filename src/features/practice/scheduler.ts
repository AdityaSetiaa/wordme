import { createEmptyCard, fsrs, FSRSVersion, Rating, type Card } from "ts-fsrs";
import type { Recall } from "./contracts";

export const schedulerVersion = "ts-fsrs@5.4.2/" + FSRSVersion;
type SavedCard = Omit<Card, "due" | "last_review"> & { due: number; last_review?: number };
const scheduler = fsrs({ enable_fuzz: false });
const grades = { again: Rating.Again, hard: Rating.Hard, good: Rating.Good, easy: Rating.Easy } as const;

function stored({ due, last_review, ...state }: Card): SavedCard {
  return { ...state, due: due.getTime(), last_review: last_review?.getTime() };
}

export function initialCard(now: number) {
  return stored(createEmptyCard(new Date(now)));
}

export function scheduleReview(card: SavedCard, rating: Recall, now: number) {
  const { due, last_review, ...state } = card;
  return stored(scheduler.next({
    ...state, due: new Date(due), last_review: last_review === undefined ? undefined : new Date(last_review),
  }, new Date(now), grades[rating]).card);
}
