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
  textMaterial,
  slidesMaterial,
  challengeMaterial,
]);

export const contentMaterialSchema = z.discriminatedUnion("format", [
  textMaterial,
  slidesMaterial,
  challengeMaterial,
  videoMaterial,
  fileMaterial,
]);
