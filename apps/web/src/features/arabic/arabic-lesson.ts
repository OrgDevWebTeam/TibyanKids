import { keepPlace, keptPlace } from "@/lib/kept-lessons";
import {
  type ArabicDay,
  type ArabicLetter,
  type ArabicProgress,
  type ArabicSentence,
  type ArabicWord,
  type LetterQuestion,
  type MeaningItem,
} from "./arabic-api";

// One lesson of the Arabic planet (Figma "Child World · 6–8", section "7· Arabic planet"). At the
// letters level a day brings three new letters (GET .../arabic/today): for each one the pet shows
// it and plays its name and its sound ("meet"), asks which letter a sound is (its questions), then
// the child traces it; a word's meaning comes last. At the words level a day brings five words: the
// pet spells each one by its letters' names and says it, the child reads it (the AI word check, three
// tries), then answers its meaning. At the sentences level a day brings five sentences: the child
// fills each one's gap with a word, then reads it whole (the AI sentence check, three tries). What
// was finished earlier today is skipped. Pure parts, and the place this device keeps.

export type LessonStep =
  | { kind: "meet"; letter: ArabicLetter }
  | { kind: "question"; question: LetterQuestion }
  | { kind: "trace"; letter: ArabicLetter }
  | { kind: "word"; word: ArabicWord }
  | { kind: "sentence"; sentence: ArabicSentence }
  | { kind: "meaning"; item: MeaningItem };

/**
 * The pet's lines said from the API (the content admin's own words and sentences), by line key:
 * "word-W-…" and "sentence-S-…", as the app's own clips are named.
 */
export function serverLines(steps: readonly LessonStep[]): Record<string, string> {
  const lines: Record<string, string> = {};
  for (const step of steps) {
    if (step.kind === "word" && step.word.voiceUrl)
      lines[`word-${step.word.code}`] = step.word.voiceUrl;
    if (step.kind === "sentence" && step.sentence.voiceUrl) {
      lines[`sentence-${step.sentence.code}`] = step.sentence.voiceUrl;
    }
  }
  return lines;
}

/**
 * Where a child stopped: the lesson's letters, words or sentences (their codes, joined by commas)
 * and word meaning, the step (from 0) and the XP it gave so far.
 */
export type SavedLesson = { items?: string; meaning?: string; step: number; xp: number };

export type ArabicLesson = {
  /** The letters the lesson teaches (the letters level). */
  letters: ArabicLetter[];
  /** The words the lesson reads (the words level). */
  words: ArabicWord[];
  /** The sentences the lesson reads (the sentences level). */
  sentences: ArabicSentence[];
  steps: LessonStep[];
  /** The step to open on: 0 for a new lesson. */
  step: number;
  xp: number;
};

/** The first item not done yet; once all are done, they come round again. */
function nextItem<T>(items: readonly T[], done: number): T | undefined {
  return items[items.length === 0 ? 0 : done % items.length];
}

const codesOf = (items: readonly { code: string }[]) => items.map((item) => item.code).join(",");

/** The codes this lesson is kept under, for "Welcome back". */
export function lessonItems(lesson: Pick<ArabicLesson, "letters" | "words" | "sentences">) {
  if (lesson.sentences.length > 0) return codesOf(lesson.sentences);
  return codesOf(lesson.words.length > 0 ? lesson.words : lesson.letters);
}

/**
 * The lesson to open. Letters: today's letters not traced yet, then the child's next word meaning.
 * Words: today's words not finished yet, each read then its meaning. Sentences: today's sentences
 * not finished yet. The lesson under way on this device goes on when it is still the same.
 */
export function buildLesson(
  today: Pick<ArabicDay, "letters" | "words"> & Partial<Pick<ArabicDay, "sentences">>,
  meanings: readonly MeaningItem[],
  progress: Pick<ArabicProgress, "meanings">,
  saved?: SavedLesson,
): ArabicLesson {
  const letters = today.letters.filter((item) => !item.finished);
  const words = today.words.filter((item) => !item.finished);
  const sentences = (today.sentences ?? []).filter((item) => !item.finished);
  // Words and sentences have no extra meaning question at the end.
  const reading = today.words.length > 0 || (today.sentences ?? []).length > 0;
  const savedMeaning = meanings.find((item) => item.code === saved?.meaning);
  // The day may have changed since, or an item was finished elsewhere: the lesson starts again.
  const kept =
    saved !== undefined &&
    (saved.items ?? "") === lessonItems({ letters, words, sentences }) &&
    (reading ? saved.meaning === undefined : saved.meaning === savedMeaning?.code);
  const meaning = reading
    ? undefined
    : kept
      ? savedMeaning
      : nextItem(meanings, progress.meanings.done);

  const steps: LessonStep[] = [
    ...letters.flatMap((letter): LessonStep[] => [
      { kind: "meet", letter },
      ...(letter.questions ?? []).map((question): LessonStep => ({ kind: "question", question })),
      { kind: "trace", letter },
    ]),
    ...words.flatMap((word): LessonStep[] => [
      { kind: "word", word },
      ...(word.meaningQuestion ? [{ kind: "meaning" as const, item: word.meaningQuestion }] : []),
    ]),
    ...sentences.map((sentence): LessonStep => ({ kind: "sentence", sentence })),
    ...(meaning ? [{ kind: "meaning" as const, item: meaning }] : []),
  ];
  const resumes = kept && saved.step < steps.length;
  return {
    letters,
    words,
    sentences,
    steps,
    step: resumes ? saved.step : 0,
    xp: resumes ? saved.xp : 0,
  };
}

/**
 * What the child learnt today, once every item of the day is finished (the letters, the words or
 * the sentences, as they read): the planet then says "come back tomorrow". Undefined while the day
 * is under way, or when it brings nothing (every item was finished before).
 */
export function finishedToday(
  today: Pick<ArabicDay, "letters" | "words"> & Partial<Pick<ArabicDay, "sentences">>,
): string[] | undefined {
  const items = [
    ...today.letters.map((item) => ({ finished: item.finished, text: item.letter })),
    ...today.words.map((item) => ({ finished: item.finished, text: item.word })),
    ...(today.sentences ?? []).map((item) => ({
      finished: item.finished,
      text: item.sentence ?? item.words.map((word) => word ?? "…").join(" "),
    })),
  ];
  if (items.length === 0 || !items.every((item) => item.finished)) return undefined;
  return items.map((item) => item.text);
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
  const { items, meaning, step, xp } = kept;
  return {
    ...(typeof items === "string" ? { items } : {}),
    ...(typeof meaning === "string" ? { meaning } : {}),
    step,
    xp,
  };
}

/** Keeps the lesson under way, or forgets it once it is finished. */
export function keepLesson(childId: string, lesson: SavedLesson | undefined): void {
  keepPlace(ARABIC_STORAGE_NAME, childId, lesson);
}
