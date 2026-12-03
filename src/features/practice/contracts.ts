export const modes = ["flashcards", "meanings", "sentences", "synonyms"] as const;
export type PracticeMode = (typeof modes)[number];
export const modeLabels: Record<PracticeMode, string> = {
  flashcards: "Flashcards", meanings: "Guess the meaning", sentences: "Sentence completion", synonyms: "Synonym matching",
};
export const ratings = ["again", "hard", "good", "easy"] as const;
export type Recall = (typeof ratings)[number];
export const ratingLabels: Record<Recall, string> = { again: "Again", hard: "Hard", good: "Good", easy: "Easy" };
export const validMode = (value: unknown): value is PracticeMode => modes.includes(value as PracticeMode);
export const validRecall = (value: unknown): value is Recall => ratings.includes(value as Recall);

export type QuestionView = {
  id: string;
  prompt: string;
  pos?: string;
  pronunciation?: string;
  definition?: string;
  example?: string;
  exampleGenerated?: boolean;
  options?: { id: string; text: string }[];
};
export type PracticeFeedback = {
  questionId: string;
  correct?: boolean;
  answer?: string;
  explanation: string;
  rating?: Recall;
  dueAt?: number;
};
export type SessionView = {
  id: string; mode: PracticeMode; total: number; answered: number; correct: number; objective: number;
  question: QuestionView | null;
  complete: boolean;
  dueAt?: number;
};
export type PracticeOverview = { due: number; active: Partial<Record<PracticeMode, string>> };
export type PracticeStats = {
  due: number; accuracy: { correct: number; total: number }; streak: number; goal: number;
  activity: { date: string; count: number }[];
  categories: { id: string; count: number }[];
  difficulties: { id: string; count: number }[];
};
