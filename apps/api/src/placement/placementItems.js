// The placement test questions (BE-05): packages/contracts/data/placement_items.json.
// The AI team writes the questions; this file checks their format when the API starts.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { z } from "zod";
import { AGE_BANDS } from "../constants/index.js";

// The tracks a child is placed in, and the Child field that keeps the starting level
export const PLACEMENT_TRACKS = Object.freeze({ quran: "quranLevel", arabic: "arabicLevel" });

const words = z.object({ ar: z.string().min(1), en: z.string().min(1) }).strict();

const itemSchema = z
  .object({
    code: z.string().regex(/^[A-Z0-9-]{1,50}$/),
    track: z.enum(Object.keys(PLACEMENT_TRACKS)),
    ageBands: z.array(z.enum(AGE_BANDS)).min(1),
    prompt: words,
    // A short text to read, or a sound to hear, before answering
    passage: words.optional(),
    audioUrl: z
      .url({ protocol: /^https$/ })
      .max(2048)
      .optional(),
    choices: z
      .array(words.extend({ id: z.string().regex(/^[a-z]$/) }).strict())
      .min(2)
      .max(6),
    answer: z.string(),
  })
  .strict()
  .refine((item) => item.choices.some((choice) => choice.id === item.answer), {
    message: "The answer must be one of the choices",
  })
  .refine((item) => new Set(item.choices.map((choice) => choice.id)).size === item.choices.length, {
    message: "Choice ids must be different",
  });

export const placementFileSchema = z
  .object({
    version: z.string().min(1),
    sample: z.boolean(),
    note: z.string().optional(),
    items: z.array(itemSchema),
  })
  .strict()
  .refine((file) => new Set(file.items.map((item) => item.code)).size === file.items.length, {
    message: "Item codes must be different",
  });

const require = createRequire(import.meta.url);
const FILE = path.join(
  path.dirname(require.resolve("@tibyan/contracts/package.json")),
  "data",
  "placement_items.json",
);

// A broken file stops the API at start, rather than giving children a broken test
export const PLACEMENT = Object.freeze(
  placementFileSchema.parse(JSON.parse(readFileSync(FILE, "utf8"))),
);

const BY_CODE = new Map(PLACEMENT.items.map((item) => [item.code, item]));

/** The questions for one track and age band, in the order of the file. */
export const itemsFor = (track, ageBand) =>
  PLACEMENT.items.filter((item) => item.track === track && item.ageBands.includes(ageBand));

export const findItem = (code) => BY_CODE.get(code);

/** A question as the child sees it: never the answer. */
export const forChild = ({ code, prompt, passage, audioUrl, choices }) => ({
  code,
  prompt,
  ...(passage && { passage }),
  ...(audioUrl && { audioUrl }),
  choices,
});

/**
 * The starting level (0 to 5) for a share of right answers. A placement only gives a starting
 * point: it never decides mastery (docs/ai/genai_and_safety_boundaries.md).
 */
export function levelForScore(score) {
  if (score >= 90) return 5;
  if (score >= 80) return 4;
  if (score >= 60) return 3;
  if (score >= 40) return 2;
  if (score >= 20) return 1;
  return 0;
}
