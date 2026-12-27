import { z } from "zod";

// The voice service makes takes with seeds 1 to 40 (services/voice, MAX_SEED)
export const MAX_SEED = 40;

// The content admin's Arabic items (features/arabic/models/ArabicItem.js). Their format here; that they fit the
// app's content (its letters, the gap and its word, different codes) is checked with the whole
// content (contentProblems, src/features/arabic/services/arabicItems.js).
const text = z
  .object({ ar: z.string().trim().min(1).max(200), en: z.string().trim().min(1).max(200) })
  .strict();
const choices = z
  .array(text.extend({ id: z.string().regex(/^[a-z]$/) }).strict())
  .min(2)
  .max(6);
const question = { choices, answer: z.string().regex(/^[a-z]$/) };

// One letter, or two written as one (لا); not a vowel mark or the line that stretches a word (ـ)
export const letterContent = z
  .object({
    letter: z
      .string()
      .trim()
      .normalize("NFC")
      .regex(/^[\u0621-\u063a\u0641-\u064a]{1,2}$/),
    name: z
      .object({ ar: z.string().trim().min(1).max(40), en: z.string().trim().min(1).max(40) })
      .strict(),
  })
  .strict();

export const wordContent = z
  .object({
    word: z.string().trim().min(1).max(30),
    meaning: text,
    question: z.object(question).strict().optional(),
  })
  .strict();

export const sentenceContent = z
  .object({
    sentence: z.string().trim().min(1).max(80),
    gap: z.number().int().min(0).max(7),
    wordCode: z.string().regex(/^W-[A-Z0-9-]{1,40}$/),
    en: z.string().trim().min(1).max(300),
  })
  .strict();

export const letterQuestionContent = z
  .object({
    letterCode: z.string().regex(/^L-[A-Z0-9-]{1,40}$/),
    prompt: text,
    ...question,
    audioUrl: z
      .url({ protocol: /^https$/ })
      .max(2048)
      .optional(),
  })
  .strict();

export const CONTENT_OF_KIND = {
  letter: letterContent,
  word: wordContent,
  sentence: sentenceContent,
  letterQuestion: letterQuestionContent,
};

// POST /content/arabic-items
export const newArabicItemSchema = z
  .object({
    kind: z.enum(["letter", "word", "sentence", "letterQuestion"]),
    content: z.object({}).passthrough(),
  })
  .strict();

// PUT /content/arabic-items/:code/voice: the take children will hear
export const voiceSchema = z.object({ seed: z.number().int().min(1).max(MAX_SEED) }).strict();

// PUT /content/arabic-items/:code
export const arabicItemSchema = z.object({ content: z.object({}).passthrough() }).strict();
