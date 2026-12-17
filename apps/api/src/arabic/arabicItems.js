// The Arabic track's content (BE-07): packages/contracts/data/arabic_items.json. Three stages:
// letters (heard and seen; the AI never scores a letter, D-017), words (read aloud, checked by the
// AI word check, FR-ARB-002) and meanings (choose what a word means). This file checks the
// format when the API starts.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { z } from "zod";

export const ARABIC_STAGES = ["letters", "words", "meanings"];
// What an attempt can be about: the stages, and the questions inside a letter
export const ARABIC_STEPS = [...ARABIC_STAGES, "questions"];

const text = z.object({ ar: z.string().min(1), en: z.string().min(1) }).strict();
const code = (prefix) => z.string().regex(new RegExp(`^${prefix}-[A-Z0-9-]{1,40}$`));

// The AI word check takes one Arabic word: Arabic letters and vowel marks only, 1 to 30 characters
// (docs/contracts/ai-result.md, POST /v1/arabic/word)
const isLetter = (c) => c >= 0x0621 && c <= 0x064a;
const isVowelMark = (c) => (c >= 0x064b && c <= 0x0652) || c === 0x0670;

/** True for one Arabic word: Arabic letters and vowel marks only, 1 to 30 characters. */
export function isArabicWord(word) {
  const chars = [...word];
  return (
    chars.length >= 1 &&
    chars.length <= 30 &&
    chars.every((ch) => isLetter(ch.codePointAt(0)) || isVowelMark(ch.codePointAt(0)))
  );
}

// A sound the app plays, from the content team's own host
const audioUrl = z
  .url({ protocol: /^https$/ })
  .max(2048)
  .optional();

const choices = z
  .array(text.extend({ id: z.string().regex(/^[a-z]$/) }).strict())
  .min(2)
  .max(6);

const oneAnswer = (q) => q.choices.some((c) => c.id === q.answer);
const distinctIds = (q) => new Set(q.choices.map((c) => c.id)).size === q.choices.length;

// A question about a letter, after it is seen and heard
const letterQuestion = z
  .object({ code: code("Q"), prompt: text, audioUrl, choices, answer: z.string() })
  .strict()
  .refine(oneAnswer, { message: "The answer must be one of the choices" })
  .refine(distinctIds, { message: "Choice ids must be different" });

export const arabicFileSchema = z
  .object({
    version: z.string().min(1),
    sample: z.boolean(),
    note: z.string().optional(),
    letters: z.array(
      z
        .object({
          code: code("L"),
          letter: z.string().min(1).max(2),
          name: text,
          audioUrl,
          questions: z.array(letterQuestion).max(10).optional(),
        })
        .strict(),
    ),
    words: z.array(
      z
        .object({
          code: code("W"),
          word: z.string().refine(isArabicWord, "one Arabic word, letters and vowel marks only"),
          meaning: text,
        })
        .strict(),
    ),
    meanings: z.array(
      z
        .object({
          code: code("M"),
          wordCode: code("W"),
          audioUrl,
          choices,
          answer: z.string(),
        })
        .strict()
        .refine(oneAnswer, { message: "The answer must be one of the choices" })
        .refine(distinctIds, { message: "Choice ids must be different" }),
    ),
  })
  .strict()
  .superRefine((file, ctx) => {
    const codes = [
      ...file.letters,
      ...file.letters.flatMap((letter) => letter.questions ?? []),
      ...file.words,
      ...file.meanings,
    ].map((item) => item.code);
    if (new Set(codes).size !== codes.length) {
      ctx.addIssue({ code: "custom", message: "Item codes must be different" });
    }
    const words = new Set(file.words.map((w) => w.code));
    for (const q of file.meanings) {
      if (!words.has(q.wordCode)) {
        ctx.addIssue({ code: "custom", message: `${q.code}: unknown word ${q.wordCode}` });
      }
    }
  });

const require = createRequire(import.meta.url);
const FILE = path.join(
  path.dirname(require.resolve("@tibyan/contracts/package.json")),
  "data",
  "arabic_items.json",
);

// A broken file stops the API at start, rather than giving children broken lessons
export const ARABIC = Object.freeze(arabicFileSchema.parse(JSON.parse(readFileSync(FILE, "utf8"))));

const byCode = (items) => new Map(items.map((item) => [item.code, item]));
const LETTERS = byCode(ARABIC.letters);
const QUESTIONS = byCode(ARABIC.letters.flatMap((letter) => letter.questions ?? []));
const WORDS = byCode(ARABIC.words);
const MEANINGS = byCode(ARABIC.meanings);

/** One item of a stage, or undefined. The code comes from the URL, so it is compared as text. */
export function findItem(stage, itemCode) {
  const items = { letters: LETTERS, questions: QUESTIONS, words: WORDS, meanings: MEANINGS }[stage];
  return items?.get(String(itemCode));
}

const withoutAnswer = ({ code: itemCode, prompt, audioUrl: sound, choices: options }) => ({
  code: itemCode,
  ...(prompt && { prompt }),
  ...(sound && { audioUrl: sound }),
  choices: options,
});

/** The items of a stage as the app sees them: never the answer of a question. */
export function itemsForApp(stage) {
  if (stage === "letters") {
    return ARABIC.letters.map(({ questions, ...letter }) => ({
      ...letter,
      ...(questions && { questions: questions.map(withoutAnswer) }),
    }));
  }
  if (stage === "words") return ARABIC.words;
  return ARABIC.meanings.map((question) => ({
    ...withoutAnswer(question),
    word: WORDS.get(question.wordCode).word,
  }));
}
