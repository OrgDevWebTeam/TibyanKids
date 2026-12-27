// The Arabic track's content (BE-07): packages/contracts/data/arabic_items.json. Four stages:
// letters (heard and seen, with any questions the content team adds; the AI never scores a letter,
// D-017), words (read aloud, checked by the AI word check, FR-ARB-002), meanings (choose what a word
// means) and sentences (fill the gap with a word, then read the whole sentence, checked by the AI
// sentence check). This file checks the format when the API starts. The content admin's own items
// (features/arabic/models/ArabicItem.js) are added to the file's once ready (src/features/arabic/services/arabicContent.js).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { arabicFileSchema } from "./arabicFile.js";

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
function withAdminItems(adminItems) {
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
export let LETTERS;

let LETTER_QUESTIONS;

let WORDS;

let MEANINGS;
export let SENTENCES;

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

/** The sentence once its gap is filled: what the child reads aloud, and what it means. */
/** A word or a sentence as the child reads it, or null. */
export function readingText(stage, itemCode) {
  const item = findItem(stage, itemCode);
  return (stage === "words" ? item?.word : item?.sentence) ?? null;
}
