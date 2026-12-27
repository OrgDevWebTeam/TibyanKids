// The Arabic track's content (BE-07): packages/contracts/data/arabic_items.json. Four stages:
// letters (heard and seen, with any questions the content team adds; the AI never scores a letter,
// D-017), words (read aloud, checked by the AI word check, FR-ARB-002), meanings (choose what a word
// means) and sentences (fill the gap with a word, then read the whole sentence, checked by the AI
// sentence check). This file checks the format when the API starts. The content admin's own items
// (features/arabic/models/ArabicItem.js) are added to the file's once ready (src/features/arabic/services/arabicContent.js).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { z } from "zod";

export const ARABIC_STAGES = ["letters", "words", "meanings", "sentences"];
// A step can also answer a question: one the content team wrote inside a letter, or one that is not
// in the content file: "Which letter do you hear?" (one for each letter, among the letters of the
// child's day) and "Which word fills the gap?" (one for each sentence, among the words of the
// child's day).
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

// The AI sentence check takes 2 to 8 Arabic words, one space between them, at most 80 characters
// (docs/contracts/ai-result.md, POST /v1/arabic/sentence)
const isArabicSentence = (sentence) => {
  const words = sentence.split(" ");
  return (
    [...sentence].length <= 80 &&
    words.length >= 2 &&
    words.length <= 8 &&
    words.every((word) => isArabicWord(word) && isLetter(word.codePointAt(0)))
  );
};

/** A word's letters, without its vowel marks. */
const lettersOf = (word) => [...word].filter((ch) => isLetter(ch.codePointAt(0))).join("");

/** The gap's letters are the word's, with at most the alif of a tanween fath after them (كِتَابًا). */
const fillsTheGap = (gapWord, word) =>
  [lettersOf(word), `${lettersOf(word)}ا`].includes(lettersOf(gapWord));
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
          // The file name of Ismail's recordings, without "_name.mp3" or "_sound.mp3"
          audio: z
            .string()
            .regex(/^\d{2}_[a-z]{1,10}$/)
            .optional(),
          // The content admin's letter: its recordings are in features/arabic/models/LetterRecording.js
          recorded: z.literal(true).optional(),
          audioUrl,
          questions: z.array(letterQuestion).max(10).optional(),
        })
        .strict()
        .refine((letter) => Boolean(letter.audio) !== Boolean(letter.recorded), {
          message: "A letter has its recordings in a file or in the database",
        }),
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
    sentences: z.array(
      z
        .object({
          code: code("S"),
          sentence: z.string().refine(isArabicSentence, "2 to 8 Arabic words, one space apart"),
          // Which word (from 0) is the gap, and the word of the file that fills it
          gap: z.number().int().min(0).max(7),
          wordCode: code("W"),
          en: z.string().min(1),
        })
        .strict(),
    ),
  })
  .strict()
  .superRefine((file, ctx) => {
    const codes = [
      ...file.letters,
      ...file.letters.flatMap((letter) => letter.questions ?? []),
      ...file.words,
      ...file.meanings,
      ...file.sentences,
    ].map((item) => item.code);
    if (new Set(codes).size !== codes.length) {
      ctx.addIssue({ code: "custom", message: "Item codes must be different" });
    }
    // Every word is spelled by its letters' names: only letters children have
    const letters = new Set(file.letters.map((l) => l.letter));
    if (letters.size !== file.letters.length) {
      ctx.addIssue({ code: "custom", message: "This letter is already there" });
    }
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
    // The gap is filled by its word, in its sentence's form; three words to choose from
    const wordOf = new Map(file.words.map((w) => [w.code, w.word]));
    for (const s of file.sentences) {
      const gapWord = s.sentence.split(" ")[s.gap];
      if (!wordOf.has(s.wordCode)) {
        ctx.addIssue({ code: "custom", message: `${s.code}: unknown word ${s.wordCode}` });
      } else if (!gapWord || !fillsTheGap(gapWord, wordOf.get(s.wordCode))) {
        ctx.addIssue({ code: "custom", message: `${s.code}: the gap is not ${s.wordCode}` });
      }
    }
    if (file.sentences.length > 0 && new Set(file.sentences.map((s) => s.wordCode)).size < 3) {
      ctx.addIssue({ code: "custom", message: "Sentences need three different words" });
    }
  });

const require = createRequire(import.meta.url);
const FILE = path.join(
  path.dirname(require.resolve("@tibyan/contracts/package.json")),
  "data",
  "arabic_items.json",
);

// A broken file stops the API at start, rather than giving children broken lessons
export const BUILT_IN = Object.freeze(
  arabicFileSchema.parse(JSON.parse(readFileSync(FILE, "utf8"))),
);

/**
 * The file's content with the content admin's own items added (features/arabic/models/ArabicItem.js): letters after
 * the 28, a word with its meaning question if it has one, a letter question inside its letter.
 */
export function withAdminItems(adminItems) {
  const kind = (name) => adminItems.filter((item) => item.kind === name);
  const questionOf = ({ code: itemCode, content }) => ({
    code: itemCode,
    prompt: content.prompt,
    ...(content.audioUrl ? { audioUrl: content.audioUrl } : {}),
    choices: content.choices,
    answer: content.answer,
  });
  const questionsOf = (letter) => [
    ...(letter.questions ?? []),
    ...kind("letterQuestion")
      .filter((item) => item.content.letterCode === letter.code)
      .map(questionOf),
  ];
  return {
    ...BUILT_IN,
    letters: [
      ...BUILT_IN.letters,
      ...kind("letter").map(({ code: itemCode, content }) => ({
        code: itemCode,
        letter: content.letter,
        name: content.name,
        recorded: true,
      })),
    ].map((letter) => {
      const questions = questionsOf(letter);
      return questions.length > 0 ? { ...letter, questions } : letter;
    }),
    words: [
      ...BUILT_IN.words,
      ...kind("word").map(({ code: itemCode, content }) => ({
        code: itemCode,
        word: content.word,
        meaning: content.meaning,
      })),
    ],
    meanings: [
      ...BUILT_IN.meanings,
      ...kind("word")
        .filter((item) => item.content.question)
        .map(({ code: itemCode, content: { question } }) => ({
          code: `M-${itemCode.slice(2)}`,
          wordCode: itemCode,
          choices: question.choices,
          answer: question.answer,
        })),
    ],
    sentences: [
      ...BUILT_IN.sentences,
      ...kind("sentence").map(({ code: itemCode, content }) => ({ code: itemCode, ...content })),
    ],
  };
}

/** What is wrong with the content once these admin items are added: ["S-X1: the gap is not W-X2"]. */
export function contentProblems(adminItems) {
  const parsed = arabicFileSchema.safeParse(withAdminItems(adminItems));
  return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
}

export let ARABIC = BUILT_IN;

const byCode = (items) => new Map(items.map((item) => [item.code, item]));
let LETTERS;
let LETTER_QUESTIONS;
let WORDS;
let MEANINGS;
let SENTENCES;
let BY_LETTER;
let MEANING_OF_WORD;
let VOICED = new Set();

/** Makes these admin items, with the file's, the content children get (src/features/arabic/services/arabicContent.js). */
export function setAdminItems(adminItems) {
  ARABIC =
    adminItems.length === 0
      ? BUILT_IN
      : Object.freeze(arabicFileSchema.parse(withAdminItems(adminItems)));
  LETTERS = byCode(ARABIC.letters);
  LETTER_QUESTIONS = byCode(ARABIC.letters.flatMap((letter) => letter.questions ?? []));
  WORDS = byCode(ARABIC.words);
  MEANINGS = byCode(ARABIC.meanings);
  SENTENCES = byCode(ARABIC.sentences);
  BY_LETTER = new Map(ARABIC.letters.map((letter) => [letter.letter, letter]));
  MEANING_OF_WORD = new Map(ARABIC.meanings.map((q) => [q.wordCode, q]));
  VOICED = new Set(adminItems.filter((item) => item.voice).map((item) => item.code));
}

/**
 * `{ voiceUrl }` for an admin word or sentence: its approved clip, said by the pet. Empty for the
 * app's own, whose clips come with the web app.
 */
export const voiceOf = (itemCode) =>
  VOICED.has(itemCode) ? { voiceUrl: `/api/v1/arabic/voice/${itemCode}` } : {};

setAdminItems([]);

/** One item of a stage, or undefined. The code comes from the URL, so it is compared as text. */
export function findItem(stage, itemCode) {
  const items = {
    letters: LETTERS,
    questions: LETTER_QUESTIONS,
    words: WORDS,
    meanings: MEANINGS,
    sentences: SENTENCES,
  }[stage];
  return items?.get(String(itemCode));
}

const withoutAnswer = ({ code: itemCode, prompt, audioUrl: sound, choices: options }) => ({
  code: itemCode,
  ...(prompt && { prompt }),
  ...(sound && { audioUrl: sound }),
  choices: options,
});

/** A meaning question as the app sees it: its word, never its answer. */
const meaningForApp = (question) => ({
  ...withoutAnswer(question),
  word: WORDS.get(question.wordCode).word,
});

/**
 * A sentence as the app sees it before its gap is filled: its words, the gap's word left out
 * (null), and never the word that fills it.
 */
export const sentenceForApp = ({ code: itemCode, sentence, gap }) => ({
  code: itemCode,
  words: sentence.split(" ").map((word, at) => (at === gap ? null : word)),
  gap,
});

/** The items of a stage as the app sees them: never the answer of a question. */
export function itemsForApp(stage) {
  if (stage === "letters") {
    return ARABIC.letters.map(({ questions, ...letter }) => ({
      ...letter,
      ...(questions && { questions: questions.map(withoutAnswer) }),
    }));
  }
  if (stage === "words") return ARABIC.words.map((word) => ({ ...word, ...voiceOf(word.code) }));
  if (stage === "sentences") {
    return ARABIC.sentences.map((sentence) => ({
      ...sentenceForApp(sentence),
      ...voiceOf(sentence.code),
    }));
  }
  return ARABIC.meanings.map(meaningForApp);
}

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

// "Which word fills the gap?": one question for each sentence, Q-GAP-<the sentence's code>
const GAP = "Q-GAP-";

/** The sentence a gap question is about, or undefined. The code comes from the URL, so it is text. */
export function gapSentence(questionCode) {
  const text = String(questionCode);
  return text.startsWith(GAP) ? SENTENCES.get(`S-${text.slice(GAP.length)}`) : undefined;
}

const GAP_PROMPT = {
  male: { ar: "اختر الكلمة التي تكمل الجملة", en: "Choose the word that completes the sentence" },
  female: {
    ar: "اختاري الكلمة التي تكمل الجملة",
    en: "Choose the word that completes the sentence",
  },
};

/**
 * A sentence's gap question: the child picks the word that fills it among `choices` (words). Each
 * choice's id is its word's code, so the API can mark it; the app shows them in a new order.
 */
export function gapQuestion(sentence, choices, { girl }) {
  return {
    code: `${GAP}${sentence.code.slice(2)}`,
    prompt: girl ? GAP_PROMPT.female : GAP_PROMPT.male,
    // The tile shows the Arabic word in both interface languages: it is what fills the gap
    choices: choices.map((word) => ({ id: word.code, ar: word.word, en: word.word })),
  };
}

/** The sentence once its gap is filled: what the child reads aloud, and what it means. */
/** A word or a sentence as the child reads it, or null. */
export function readingText(stage, itemCode) {
  const item = findItem(stage, itemCode);
  return (stage === "words" ? item?.word : item?.sentence) ?? null;
}

export const filledSentence = ({ sentence, en }) => ({ sentence, en });
