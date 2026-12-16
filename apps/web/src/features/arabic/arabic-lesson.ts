import {
  type ArabicLetter,
  type ArabicProgress,
  type LetterQuestion,
  type MeaningItem,
} from "./arabic-api";

// One lesson of the Arabic planet (Figma "Child World · 6–8", section "7· Arabic planet"): a
// letter's questions, its tracing, then a word's meaning. Its steps are what the API has, so a
// letter without questions starts at its tracing. Pure parts, and the place this device keeps.

export type LessonStep =
  | { kind: "question"; question: LetterQuestion }
  | { kind: "trace"; letter: ArabicLetter }
  | { kind: "meaning"; item: MeaningItem };

/** Where a child stopped: the lesson's items, the step (from 0) and the XP it gave so far. */
export type SavedLesson = { letter?: string; meaning?: string; step: number; xp: number };

export type ArabicLesson = {
  letter?: ArabicLetter;
  steps: LessonStep[];
  /** The step to open on: 0 for a new lesson. */
  step: number;
  xp: number;
};

/** The first item not done yet; once all are done, they come round again. */
function nextItem<T>(items: readonly T[], done: number): T | undefined {
  return items[items.length === 0 ? 0 : done % items.length];
}

/** The lesson to open: the one under way on this device, or the child's next letter and word. */
export function buildLesson(
  letters: readonly ArabicLetter[],
  meanings: readonly MeaningItem[],
  progress: Pick<ArabicProgress, "letters" | "meanings">,
  saved?: SavedLesson,
): ArabicLesson {
  const savedLetter = letters.find((item) => item.code === saved?.letter);
  const savedMeaning = meanings.find((item) => item.code === saved?.meaning);
  // The content may have changed since: a lesson whose items are gone starts again.
  const kept =
    saved !== undefined &&
    saved.letter === savedLetter?.code &&
    saved.meaning === savedMeaning?.code;
  const letter = kept ? savedLetter : nextItem(letters, progress.letters.done);
  const meaning = kept ? savedMeaning : nextItem(meanings, progress.meanings.done);

  const steps: LessonStep[] = [
    ...(letter
      ? [
          ...(letter.questions ?? []).map((question): LessonStep => ({
            kind: "question",
            question,
          })),
          { kind: "trace" as const, letter },
        ]
      : []),
    ...(meaning ? [{ kind: "meaning" as const, item: meaning }] : []),
  ];
  const resumes = kept && saved.step < steps.length;
  return {
    ...(letter ? { letter } : {}),
    steps,
    step: resumes ? saved.step : 0,
    xp: resumes ? saved.xp : 0,
  };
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

// Storage can be missing or full (private windows, blocked site data): every access is guarded,
// and the lesson then starts from its first step.
function readLessons(): Record<string, unknown> {
  try {
    const value = JSON.parse(localStorage.getItem(ARABIC_STORAGE_NAME) ?? "{}") as unknown;
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

const isCount = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 0;

export function savedLesson(childId: string): SavedLesson | undefined {
  const value = readLessons()[childId];
  if (typeof value !== "object" || value === null) return undefined;
  const { letter, meaning, step, xp } = value as Record<string, unknown>;
  if (!isCount(step) || !isCount(xp)) return undefined;
  return {
    ...(typeof letter === "string" ? { letter } : {}),
    ...(typeof meaning === "string" ? { meaning } : {}),
    step,
    xp,
  };
}

/** Keeps the lesson under way, or forgets it once it is finished. */
export function keepLesson(childId: string, lesson: SavedLesson | undefined): void {
  const lessons = readLessons();
  if (lesson) lessons[childId] = lesson;
  else delete lessons[childId];
  try {
    localStorage.setItem(ARABIC_STORAGE_NAME, JSON.stringify(lessons));
  } catch {
    // Not kept: the lesson starts from its first step next time.
  }
}
