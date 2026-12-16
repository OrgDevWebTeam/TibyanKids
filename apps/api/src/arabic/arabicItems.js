// The Arabic track's content (BE-07): packages/contracts/data/arabic_items.json. Three stages:
// letters (heard and seen; the AI never scores a letter, D-017), words (read aloud, checked by the
// AI word check, FR-ARB-002) and meanings (choose what a word means). This file checks the
// format when the API starts.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { z } from "zod";

export const ARABIC_STAGES = ["letters", "words", "meanings"];
// A step can also answer a letter's question ("Which letter do you hear?"). The questions are not
// in the content file: each letter has one, made from the letters of the child's day.
export const QUESTIONS = "questions";
export const ATTEMPT_STAGES = [...ARABIC_STAGES, QUESTIONS];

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
          // The file name of Ismail's recordings, without "_name.mp3" or "_sound.mp3"
          audio: z.string().regex(/^\d{2}_[a-z]{1,10}$/),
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
          choices: z
            .array(text.extend({ id: z.string().regex(/^[a-z]$/) }).strict())
            .min(2)
            .max(6),
          answer: z.string(),
        })
        .strict()
        .refine((q) => q.choices.some((c) => c.id === q.answer), {
          message: "The answer must be one of the choices",
        })
        .refine((q) => new Set(q.choices.map((c) => c.id)).size === q.choices.length, {
          message: "Choice ids must be different",
        }),
    ),
  })
  .strict()
  .superRefine((file, ctx) => {
    const codes = [...file.letters, ...file.words, ...file.meanings].map((item) => item.code);
    if (new Set(codes).size !== codes.length) {
      ctx.addIssue({ code: "custom", message: "Item codes must be different" });
    }
    // Every word is spelled by its letters' names: only the 28 letters of the file
    const letters = new Set(file.letters.map((l) => l.letter));
    for (const w of file.words) {
      const unknown = [...w.word].filter((ch) => isLetter(ch.codePointAt(0)) && !letters.has(ch));
      if (unknown.length > 0) {
        ctx.addIssue({ code: "custom", message: `${w.code}: no letter ${unknown.join(" ")}` });
      }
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
const WORDS = byCode(ARABIC.words);
const MEANINGS = byCode(ARABIC.meanings);

/** One item of a stage, or undefined. The code comes from the URL, so it is compared as text. */
export function findItem(stage, itemCode) {
  const items = { letters: LETTERS, words: WORDS, meanings: MEANINGS }[stage];
  return items?.get(String(itemCode));
}

/** A meaning question as the app sees it: never its answer. */
const meaningForApp = ({ code: itemCode, wordCode, choices }) => ({
  code: itemCode,
  word: WORDS.get(wordCode).word,
  choices,
});

/** The items of a stage as the app sees them: never the answer of a meaning question. */
export function itemsForApp(stage) {
  if (stage === "letters") return ARABIC.letters;
  if (stage === "words") return ARABIC.words;
  return ARABIC.meanings.map(meaningForApp);
}

const BY_LETTER = new Map(ARABIC.letters.map((letter) => [letter.letter, letter]));
const MEANING_OF_WORD = new Map(ARABIC.meanings.map((q) => [q.wordCode, q]));

/** A word's letters, in order, as the content file's letters (its vowel marks left out). */
export const spellingOf = (word) =>
  [...word].filter((ch) => BY_LETTER.has(ch)).map((ch) => BY_LETTER.get(ch));

/** The meaning question of a word, without its answer, or undefined. */
export function meaningOfWord(wordCode) {
  const question = MEANING_OF_WORD.get(wordCode);
  return question && meaningForApp(question);
}

// "Which letter do you hear?": one question for each letter, Q-HEAR-<the letter's code>
const HEAR = "Q-HEAR-";

/** The letter a question asks for, or undefined. The code comes from the URL, so it is text. */
export function questionLetter(questionCode) {
  const text = String(questionCode);
  return text.startsWith(HEAR) ? LETTERS.get(`L-${text.slice(HEAR.length)}`) : undefined;
}

const PROMPT = {
  male: { ar: "استمع… أي حرف تسمع؟", en: "Listen… which letter do you hear?" },
  female: { ar: "استمعي… أي حرف تسمعين؟", en: "Listen… which letter do you hear?" },
};

/**
 * A letter's question: its sound plays, and the child picks it among `choices` (letters). Each
 * choice's id is its letter's code, so the API can mark it; the app shows them in a new order.
 */
export function hearQuestion(letter, choices, { soundUrl, girl }) {
  return {
    code: `${HEAR}${letter.code.slice(2)}`,
    prompt: girl ? PROMPT.female : PROMPT.male,
    ...(soundUrl ? { audioUrl: soundUrl } : {}),
    choices: choices.map((choice) => ({
      id: choice.code,
      ar: `حرف ال${choice.name.ar} ${choice.letter}`,
      en: `${choice.name.en} ${choice.letter}`,
    })),
  };
}
