import { type ApiResult, apiRequest } from "@/shared/api/client";

// The Arabic track (BE-07): letters, words, their meanings and sentences. The content comes from
// the API, never from this app. The right answer stays in the API, which marks each answer. The
// Arabic planet's day (GET .../arabic/today) gives the child's level and today's items: letters,
// each with its question ("Which letter do you hear?") and Ismail's recordings of its name and sound
// once the API has them (LETTER_AUDIO_DIR); words, spelled by their letters; or sentences, each
// with a gap to fill. A letter can also have questions the content team wrote; it has none yet.

/** A text in both interface languages. */
export type Words = { ar: string; en: string };

export type ArabicChoice = Words & { id: string };

/** A question about a letter ("Which letter do you hear?"), with its sound when it has one. */
export type LetterQuestion = {
  code: string;
  prompt: Words;
  audioUrl?: string;
  choices: ArabicChoice[];
};

export type ArabicLetter = {
  code: string;
  letter: string;
  name: Words;
  /** The letter's sound ("ba"). */
  audioUrl?: string;
  /** The letter's name ("baa"). */
  nameAudioUrl?: string;
  questions?: LetterQuestion[];
  /** Today's letters only: the child traced it. */
  finished?: boolean;
};

/** One of a word's letters, to spell it by its name. */
export type SpelledLetter = { code: string; letter: string; name: Words; nameAudioUrl?: string };

/** "What does this word mean?": a vowelled word and its possible meanings. */
export type MeaningItem = {
  code: string;
  word: string;
  audioUrl?: string;
  choices: ArabicChoice[];
};

/** A word of the day: spelled by its letters' names, read aloud, then its meaning. */
export type ArabicWord = {
  code: string;
  word: string;
  meaning: Words;
  letters: SpelledLetter[];
  meaningQuestion?: MeaningItem;
  /** The pet saying it: the content admin's own words only (the app's clips come with the app). */
  voiceUrl?: string;
  /** How many times the child read it. */
  tries: number;
  /** Read right, or read three times. */
  finished: boolean;
};

/** "Which word fills the gap?": the day's words, the sentence's own among them. */
export type GapQuestion = { code: string; prompt: Words; choices: ArabicChoice[] };

/** A sentence once its gap is filled: what the child reads aloud, and what it means. */
export type FilledSentence = { sentence: string; en: string };

/**
 * A sentence of the day: its words with the gap's word left out (null), its gap question, then the
 * child reads it whole. The whole sentence comes with a right answer, or once it was read.
 */
export type ArabicSentence = {
  code: string;
  words: (string | null)[];
  gap: number;
  question: GapQuestion;
  /** The pet saying it: the content admin's own sentences only. */
  voiceUrl?: string;
  /** How many times the child read it. */
  tries: number;
  /** Read right, or read three times. */
  finished: boolean;
} & Partial<FilledSentence>;

/** The Arabic planet's level, from the child's Arabic level: null before the placement test. */
export type ArabicLevel = "letters" | "words" | "sentences" | null;

export type ArabicDay = {
  level: ArabicLevel;
  letters: ArabicLetter[];
  words: ArabicWord[];
  sentences: ArabicSentence[];
};

/** How many items of a stage the child has done. */
type StageProgress = { items: number; done: number; tries: number };
export type ArabicProgress = Record<"letters" | "words" | "meanings" | "sentences", StageProgress>;

/**
 * A saved step: whether it was right, and the XP it just gave (0 for nothing new). A right answer to
 * a gap question also gives the whole sentence.
 */
export type StepResult = { correct: boolean; xp: number; filled?: FilledSentence };

/** The address of the child's Arabic lessons. */
const arabicPath = (childId: string) => `/api/v1/children/${encodeURIComponent(childId)}/arabic`;

/** Reads the letters or the words of the lesson. */
async function listItems<T>(token: string, childId: string, stage: "letters" | "meanings") {
  const result = await apiRequest<{ items: T[] }>(`${arabicPath(childId)}/items?stage=${stage}`, {
    token,
  });
  return result.ok ? ({ ok: true, data: result.data.items } as const) : result;
}

/** The letters, in their order (GET /children/:id/arabic/items?stage=letters). */
export const listLetters = (token: string, childId: string): Promise<ApiResult<ArabicLetter[]>> =>
  listItems<ArabicLetter>(token, childId, "letters");

/** The word meanings, without their answers (GET /children/:id/arabic/items?stage=meanings). */
export const listMeanings = (token: string, childId: string): Promise<ApiResult<MeaningItem[]>> =>
  listItems<MeaningItem>(token, childId, "meanings");

/** The child's level and today's items (GET /children/:id/arabic/today). */
export async function getArabicToday(
  token: string,
  childId: string,
): Promise<ApiResult<ArabicDay>> {
  const result = await apiRequest<{ level: ArabicLevel; items: unknown[] }>(
    `${arabicPath(childId)}/today`,
    { token },
  );
  if (!result.ok) return result;
  const { level, items } = result.data;
  return {
    ok: true,
    data: {
      level,
      letters: level === "letters" ? (items as ArabicLetter[]) : [],
      words: level === "words" ? (items as ArabicWord[]) : [],
      sentences: level === "sentences" ? (items as ArabicSentence[]) : [],
    },
  };
}

/** What the child has done in each stage (GET /children/:id/arabic/progress). */
export async function getArabicProgress(
  token: string,
  childId: string,
): Promise<ApiResult<ArabicProgress>> {
  const result = await apiRequest<{ progress: ArabicProgress }>(`${arabicPath(childId)}/progress`, {
    token,
  });
  return result.ok ? { ok: true, data: result.data.progress } : result;
}

/** Saves one step of a lesson. */
async function saveStep(
  token: string,
  path: string,
  body: { clientAttemptId: string; choice?: string },
): Promise<ApiResult<StepResult>> {
  const result = await apiRequest<{
    attempt: { correct: boolean };
    reward?: { xp: number } | null;
    filled?: FilledSentence;
  }>(path, { method: "POST", token, body });
  if (!result.ok) return result;
  const { attempt, reward, filled } = result.data;
  return {
    ok: true,
    data: { correct: attempt.correct, xp: reward?.xp ?? 0, ...(filled ? { filled } : {}) },
  };
}

/** A letter traced (POST .../arabic/letters/:code/complete). The same attempt id is one step. */
export const completeLetter = (
  token: string,
  childId: string,
  code: string,
  clientAttemptId: string,
) =>
  saveStep(token, `${arabicPath(childId)}/letters/${encodeURIComponent(code)}/complete`, {
    clientAttemptId,
  });

/** Sends the answer to a letter's question, a gap or a word's meaning. */
export const answerArabic = (
  token: string,
  childId: string,
  kind: "questions" | "meanings",
  code: string,
  choice: string,
  clientAttemptId: string,
) =>
  saveStep(token, `${arabicPath(childId)}/${kind}/${encodeURIComponent(code)}/answer`, {
    clientAttemptId,
    choice,
  });

/**
 * A word or a sentence read aloud: "checked" (accepted, or not recognised: "uncertain", read
 * again), or "unclear" when the recording could not be heard (not a try in the API).
 */
/** What was not heard as written, counted from 0: a sentence's words, or a word's letters. */
export type ReadingMarks = { words: number[]; letters: number[] };

/**
 * A reading's answer: checked by the AI; unclear (a try, with the tries so far); or "finished",
 * when the API refuses it because the item was already read right or read three times.
 */
export type WordCheck =
  | { kind: "checked"; accepted: boolean; tries: number; xp: number; marks?: ReadingMarks }
  | { kind: "unclear"; tries?: number }
  | { kind: "finished" };

/** Uploads one reading of a word or a sentence; it is never stored. */
export async function readAloud(
  token: string,
  childId: string,
  stage: "words" | "sentences",
  code: string,
  recording: { audio: Blob; clientAttemptId: string },
): Promise<ApiResult<WordCheck>> {
  const form = new FormData();
  form.set("clientAttemptId", recording.clientAttemptId);
  form.set(
    "audio",
    recording.audio,
    recording.audio.type.includes("mp4") ? "reading.m4a" : "reading.webm",
  );
  const result = await apiRequest<{
    status: string;
    attempt?: { decision: string | null };
    tries?: number;
    reward?: { xp: number } | null;
    marks?: ReadingMarks;
  }>(`${arabicPath(childId)}/${stage}/${encodeURIComponent(code)}/attempts`, {
    method: "POST",
    token,
    body: form,
  });
  if (!result.ok) {
    return result.error.kind === "conflict" ? { ok: true, data: { kind: "finished" } } : result;
  }
  if (result.data.status === "record_again" || !result.data.attempt) {
    const { tries } = result.data;
    return { ok: true, data: { kind: "unclear", ...(tries === undefined ? {} : { tries }) } };
  }
  return {
    ok: true,
    data: {
      kind: "checked",
      accepted: result.data.attempt.decision === "accepted",
      tries: result.data.tries ?? 0,
      xp: result.data.reward?.xp ?? 0,
      ...(result.data.marks ? { marks: result.data.marks } : {}),
    },
  };
}
