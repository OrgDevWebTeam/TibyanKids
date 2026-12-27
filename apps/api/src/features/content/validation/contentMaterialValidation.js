import { z } from "zod";

const slideSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    text: z.string().trim().min(1).max(10000),
  })
  .strict();

const questionSchema = z
  .object({
    prompt: z.string().trim().min(1).max(500),
    options: z.array(z.string().trim().min(1).max(300)).min(2).max(6),
  })
  .strict();

const textMaterial = z
  .object({
    format: z.literal("text"),
    text: z.string().trim().min(1).max(50000),
  })
  .strict();

const slidesMaterial = z
  .object({
    format: z.literal("slides"),
    slides: z.array(slideSchema).min(1).max(50),
  })
  .strict();

const challengeMaterial = z
  .object({
    format: z.literal("challenge"),
    questions: z.array(questionSchema).min(1).max(30),
  })
  .strict();

const code = z.string().regex(/^[A-Za-z0-9_-]{1,30}$/);
const words = z.strictObject({
  ar: z.string().trim().min(1).max(500),
  en: z.string().trim().min(1).max(500),
});
/** Whether no code is there twice. */
const distinctCodes = (items) => new Set(items.map((item) => item.code)).size === items.length;
const faithQuestion = z
  .strictObject({
    code,
    prompt: words,
    audioUrl: z
      .url({ protocol: /^https$/ })
      .max(2048)
      .optional(),
    choices: z
      .array(z.strictObject({ code, label: words }))
      .min(2)
      .max(6)
      .refine(distinctCodes),
    answer: code,
    // The second of the lesson's video where it stops for this question. Without it, or without a
    // video, the question comes after the video.
    at: z.number().min(0).max(86400).optional(),
  })
  .refine((q) => q.choices.some((c) => c.code === q.answer));
export const faithMaterial = z.strictObject({
  format: z.literal("faith"),
  title: words,
  questions: z.array(faithQuestion).min(1).max(30).refine(distinctCodes),
});
// A Character lesson has the same questions as a Faith lesson (the Manners planet), with no review.
export const characterMaterial = faithMaterial.extend({ format: z.literal("character") });
export const faithAnswerSchema = z.strictObject({
  clientAttemptId: z.uuid().toLowerCase(),
  choice: code,
});

export const lessonDoneSchema = z.strictObject({ lessonId: z.string().regex(/^[0-9a-f]{24}$/i) });

const mediaFields = {
  storageKey: z.uuid(),
  mimeType: z.string(),
  size: z
    .number()
    .int()
    .positive()
    .max(20 * 1024 * 1024),
  fileName: z.string().min(1).max(200),
};

const videoMaterial = z
  .object({
    format: z.literal("video"),
    ...mediaFields,
    mimeType: z.literal("video/mp4"),
  })
  .strict();

const fileMaterial = z
  .object({
    format: z.literal("file"),
    ...mediaFields,
    mimeType: z.literal("application/pdf"),
  })
  .strict();

export const contentMaterialInputSchema = z.discriminatedUnion("format", [
  faithMaterial,
  characterMaterial,
  textMaterial,
  slidesMaterial,
  challengeMaterial,
]);

export const contentMaterialSchema = z.discriminatedUnion("format", [
  textMaterial,
  slidesMaterial,
  challengeMaterial,
  faithMaterial,
  characterMaterial,
  videoMaterial,
  fileMaterial,
]);
