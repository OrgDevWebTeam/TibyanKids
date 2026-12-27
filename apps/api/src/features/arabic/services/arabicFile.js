import { z } from "zod";

export const ARABIC_STAGES = ["letters", "words", "meanings", "sentences"];

// A step can also answer a question: one the content team wrote inside a letter, or one that is not
// in the content file: "Which letter do you hear?" (one for each letter, among the letters of the
// child's day) and "Which word fills the gap?" (one for each sentence, among the words of the
// child's day).
export const QUESTIONS = "questions";

export const ATTEMPT_STAGES = [...ARABIC_STAGES, QUESTIONS];

export const text = z.object({ ar: z.string().min(1), en: z.string().min(1) }).strict();

/** An item code that starts with this prefix. */
const code = (prefix) => z.string().regex(new RegExp(`^${prefix}-[A-Z0-9-]{1,40}$`));

/** Whether it is an Arabic letter; the AI takes one word of 1 to 30 letters and vowel marks. */
const isLetter = (c) => c >= 0x0621 && c <= 0x064a;

/** Whether the character is an Arabic vowel mark. */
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

/** Whether the AI can check it: 2 to 8 Arabic words, one space between, at most 80 characters. */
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

export const choices = z
  .array(text.extend({ id: z.string().regex(/^[a-z]$/) }).strict())
  .min(2)
  .max(6);

/** Whether the answer is one of the choices. */
const oneAnswer = (q) => q.choices.some((c) => c.id === q.answer);

/** Whether every choice has its own id. */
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
