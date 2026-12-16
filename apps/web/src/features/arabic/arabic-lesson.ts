import { keepPlace, keptPlace } from "@/lib/kept-lessons";
import {
  type ArabicLetter,
  type ArabicProgress,
  type LetterQuestion,
  type MeaningItem,
} from "./arabic-api";

// One lesson of the Arabic planet (Figma "Child World · 6–8", section "7· Arabic planet"). At the
// letters level a day brings three new letters (GET .../arabic/today): for each one the pet shows
// it and plays its name and its sound ("meet"), asks which letter a sound is (its questions), then
// the child traces it; a word's meaning comes last. Letters traced earlier today are skipped. Pure
// parts, and the place this device keeps.

export type LessonStep =
  | { kind: "meet"; letter: ArabicLetter }
  | { kind: "question"; question: LetterQuestion }
  | { kind: "trace"; letter: ArabicLetter }
  | { kind: "meaning"; item: MeaningItem };

/**
 * Where a child stopped: the lesson's letters (their codes, joined by commas) and word, the step
 * (from 0) and the XP it gave so far.
 */
export type SavedLesson = { letters?: string; meaning?: string; step: number; xp: number };

export type ArabicLesson = {
  /** The letters the lesson teaches. */
  letters: ArabicLetter[];
  steps: LessonStep[];
  /** The step to open on: 0 for a new lesson. */
  step: number;
  xp: number;
};

/** The first item not done yet; once all are done, they come round again. */
function nextItem<T>(items: readonly T[], done: number): T | undefined {
  return items[items.length === 0 ? 0 : done % items.length];
}

const codesOf = (letters: readonly ArabicLetter[]) => letters.map((item) => item.code).join(",");

/**
 * The lesson to open: today's letters not traced yet, then the child's next word meaning. The lesson
 * under way on this device goes on when it is still the same.
 */
export function buildLesson(
  today: readonly ArabicLetter[],
  meanings: readonly MeaningItem[],
  progress: Pick<ArabicProgress, "meanings">,
  saved?: SavedLesson,
): ArabicLesson {
  const letters = today.filter((item) => !item.finished);
  const savedMeaning = meanings.find((item) => item.code === saved?.meaning);
  // The day may have changed since, or a letter was traced elsewhere: the lesson starts again.
  const kept =
    saved !== undefined &&
    (saved.letters ?? "") === codesOf(letters) &&
    saved.meaning === savedMeaning?.code;
  const meaning = kept ? savedMeaning : nextItem(meanings, progress.meanings.done);

  const steps: LessonStep[] = [
    ...letters.flatMap((letter): LessonStep[] => [
      { kind: "meet", letter },
      ...(letter.questions ?? []).map((question): LessonStep => ({ kind: "question", question })),
      { kind: "trace", letter },
    ]),
    ...(meaning ? [{ kind: "meaning" as const, item: meaning }] : []),
  ];
  const resumes = kept && saved.step < steps.length;
  return { letters, steps, step: resumes ? saved.step : 0, xp: resumes ? saved.xp : 0 };
}

/** The letter a step is about, if any. */
export function stepLetter(step: LessonStep, letters: readonly ArabicLetter[]) {
  if (step.kind === "meet" || step.kind === "trace") return step.letter;
  if (step.kind === "question") {
    return letters.find((item) => item.questions?.some((q) => q.code === step.question.code));
  }
  return undefined;
}

/** The choices in a new order, as the design asks on every load. */
export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let last = result.length - 1; last > 0; last -= 1) {
    const other = Math.floor(random() * (last + 1));
    [result[last], result[other]] = [result[other] as T, result[last] as T];
  }
  return result;
}

/** Where the lessons under way are kept: child id to lesson. */
export const ARABIC_STORAGE_NAME = "tibyan.arabic.v1";

export function savedLesson(childId: string): SavedLesson | undefined {
  const kept = keptPlace(ARABIC_STORAGE_NAME, childId);
  if (!kept) return undefined;
  const { letters, meaning, step, xp } = kept;
  return {
    ...(typeof letters === "string" ? { letters } : {}),
    ...(typeof meaning === "string" ? { meaning } : {}),
    step,
    xp,
  };
}

/** Keeps the lesson under way, or forgets it once it is finished. */
export function keepLesson(childId: string, lesson: SavedLesson | undefined): void {
  keepPlace(ARABIC_STORAGE_NAME, childId, lesson);
}
