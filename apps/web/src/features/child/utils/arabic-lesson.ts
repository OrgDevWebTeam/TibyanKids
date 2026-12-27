import { keepPlace, keptPlace } from "@/shared/utils/kept-lessons";
import {
  type ArabicDay,
  type ArabicLetter,
  type ArabicProgress,
  type ArabicSentence,
  type ArabicWord,
  type LetterQuestion,
  type MeaningItem,
} from "@/features/child/api/arabic-api";

// One lesson of the Arabic planet (Figma "Child World · 6–8", section "7· Arabic planet"). At the
// letters level a lesson has three letters (GET .../arabic/today gives the next ones, with no daily
// limit): for each one the pet shows
// it and plays its name and its sound ("meet"), asks which letter a sound is (its questions), then
// the child traces it; a word's meaning comes last. At the words level it has five words: the
// pet spells each one by its letters' names and says it, the child reads it (the AI word check, three
// tries), then answers its meaning. At the sentences level it has five sentences: the child
// fills each one's gap with a word, then reads it whole (the AI sentence check, three tries). What
// was finished before is skipped. Pure parts, and the place this device keeps.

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

type Items = Pick<ArabicLesson, "letters" | "words" | "sentences">;

function stepsOf({ letters, words, sentences }: Items, meaning?: MeaningItem): LessonStep[] {
  return [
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
}

/** A step that finishes an item the child finished already. */
const isBehind = (step: LessonStep) =>
  (step.kind === "trace" && step.letter.finished) ||
  (step.kind === "word" && step.word.finished) ||
  (step.kind === "sentence" && step.sentence.finished);

/**
 * The lesson under way on this device, on the step the child left: with its items finished on the
 * way there. Undefined once it is not the same any more (its items changed, or were finished on
 * another device).
 */
function resumed(today: Items, meanings: readonly MeaningItem[], saved?: SavedLesson) {
  if (!saved || saved.step === 0) return undefined;
  const codes = (saved.items ?? "").split(",");
  const kept = <T extends { code: string }>(items: readonly T[]) =>
    codes.flatMap((code) => items.filter((item) => item.code === code));
  const items: Items = {
    letters: kept(today.letters),
    words: kept(today.words),
    sentences: kept(today.sentences),
  };
  const left = [...today.letters, ...today.words, ...today.sentences].filter(
    (item) => !item.finished,
  );
  const meaning = meanings.find((item) => item.code === saved.meaning);
  // Only the letters level ends with a word's meaning of its own
  const ends = items.letters.length > 0 ? saved.meaning === meaning?.code : !saved.meaning;
  const steps = stepsOf(items, meaning);
  const same =
    lessonItems(items) === (saved.items ?? "") &&
    left.every((item) => codes.includes(item.code)) &&
    ends &&
    saved.step < steps.length &&
    !steps.slice(saved.step).some(isBehind);
  return same ? { ...items, steps, step: saved.step, xp: saved.xp } : undefined;
}

/**
 * The lesson to open: the one under way on this device, where the child left it. Else a new one.
 * Letters: those of the set not traced yet, then the child's next word meaning. Words: those not
 * finished yet, each read then its meaning. Sentences: those not finished yet.
 */
export function buildLesson(
  today: Pick<ArabicDay, "letters" | "words"> & Partial<Pick<ArabicDay, "sentences">>,
  meanings: readonly MeaningItem[],
  progress: Pick<ArabicProgress, "meanings">,
  saved?: SavedLesson,
): ArabicLesson {
  const all = { ...today, sentences: today.sentences ?? [] };
  const goesOn = resumed(all, meanings, saved);
  if (goesOn) return goesOn;
  const letters = today.letters.filter((item) => !item.finished);
  const words = today.words.filter((item) => !item.finished);
  const sentences = all.sentences.filter((item) => !item.finished);
  // Words and sentences have no extra meaning question at the end.
  const reading = today.words.length > 0 || all.sentences.length > 0;
  const meaning = reading ? undefined : nextItem(meanings, progress.meanings.done);
  const items = { letters, words, sentences };
  return { ...items, steps: stepsOf(items, meaning), step: 0, xp: 0 };
}

/** Every item of the child's level is finished: the API has no next set, though the level has items. */
export const isLevelDone = (
  { level, letters, words, sentences }: ArabicDay,
  progress: ArabicProgress,
) =>
  level !== null &&
  letters.length + words.length + sentences.length === 0 &&
  progress[level].items > 0;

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
