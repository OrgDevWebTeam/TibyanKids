import { z } from "zod";
import { RECITATION_LEVELS } from "./ai";

/**
 * AI statistics for the admin page (AI-06, docs/contracts/ai-stats.md). Owner: Qussai.
 * The API computes them from saved attempts and teacher notes; the admin screen (FE-14) shows them.
 *
 * PRIVACY: counts, rates and times only. No child, family or teacher id, no audio and no text.
 * The strict schemas reject any field not listed here.
 */

export const AI_STATS_VERSION = "1.0";

/** Rates and times are null for a group with fewer attempts than this. Counts are always shown. */
export const AI_STATS_MIN_GROUP_SIZE = 5;

/** Longest window one request may ask for, in days. */
export const AI_STATS_MAX_DAYS = 90;

/** Window used when the request gives no dates, in days (today included). */
export const AI_STATS_DEFAULT_DAYS = 7;

/** The same values as AGE_BANDS in apps/api/src/shared/constants.js. */
export const AI_STATS_AGE_BANDS = ["6-8", "9-11", "12-14"] as const;

/** Why the API saved a fallback result (AI_FAILURES in apps/api/src/features/quran/models/QuranAttempt.js). */
export const AI_STATS_FAILURES = [
  "timeout",
  "unreachable",
  "ai_error",
  "bad_request",
  "invalid_result",
] as const;

/** Where a teacher note came from (NOTE_SOURCES in apps/api/src/features/teaching/services/noteRules.js). */
export const AI_STATS_NOTE_SOURCES = [
  "uncertain_ayah",
  "retry_limit",
  "incomplete_session",
  "review_sample",
] as const;

const count = z.number().int().min(0);
const rate = z.number().min(0).max(1).nullable();
const ms = z.number().int().min(0);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const decisionCountsSchema = z
  .object({
    accepted: count,
    error: count,
    uncertain: count,
  })
  .strict();

const decisionRatesSchema = z
  .object({
    accepted: rate,
    error: rate,
    uncertain: rate,
  })
  .strict();

const failureCountsSchema = z
  .object({
    timeout: count,
    unreachable: count,
    ai_error: count,
    bad_request: count,
    invalid_result: count,
  })
  .strict();

const latencySchema = z
  .object({
    p50: ms,
    p95: ms,
    max: ms,
  })
  .strict();

/** The numbers of one group of attempts. */
export const aiStatsGroupSchema = z
  .object({
    attempts: count,
    decisions: decisionCountsSchema,
    decisionRates: decisionRatesSchema,
    fallbacks: count,
    fallbacksByFailure: failureCountsSchema,
    fallbackRate: rate,
    latencyMs: latencySchema.nullable(),
  })
  .strict();
export type AiStatsGroup = z.infer<typeof aiStatsGroupSchema>;

const ageBandGroupSchema = aiStatsGroupSchema
  .extend({ ageBand: z.enum(AI_STATS_AGE_BANDS) })
  .strict();
const levelGroupSchema = aiStatsGroupSchema.extend({ level: z.enum(RECITATION_LEVELS) }).strict();
const modelGroupSchema = aiStatsGroupSchema
  .extend({ model: z.string().min(1).max(64), modelVersion: z.string().min(1).max(64) })
  .strict();

/** Recited ayat (QuranAttempt). */
export const aiStatsAyatSchema = z
  .object({
    total: aiStatsGroupSchema,
    byLevel: z.array(levelGroupSchema),
    byAgeBand: z.array(ageBandGroupSchema),
    byModel: z.array(modelGroupSchema),
  })
  .strict();

/** Words read aloud in the Arabic words stage (ArabicAttempt with an AI result). */
export const aiStatsWordsSchema = z
  .object({
    total: aiStatsGroupSchema,
    byAgeBand: z.array(ageBandGroupSchema),
    byModel: z.array(modelGroupSchema),
  })
  .strict();

/** Teacher notes: what was sent to a teacher, and how fast teachers decided. */
export const aiStatsEscalationsSchema = z
  .object({
    opened: count,
    openedBySource: z
      .object({
        uncertain_ayah: count,
        retry_limit: count,
        incomplete_session: count,
        review_sample: count,
      })
      .strict(),
    decided: count,
    openNow: count,
    hoursToDecision: z
      .object({ p50: z.number().min(0), p95: z.number().min(0) })
      .strict()
      .nullable(),
  })
  .strict();

const teacherDecisionsSchema = z
  .object({
    decided: count,
    correct: count,
    needsPractice: count,
    poorAudio: count,
  })
  .strict();

/** What teachers decided on the ayat the model sent them. */
export const aiStatsTeacherAgreementSchema = z
  .object({
    uncertainAyat: teacherDecisionsSchema,
    reviewSample: teacherDecisionsSchema.extend({ missedErrorRate: rate }).strict(),
  })
  .strict();

/** One day of the window, counts only, for a chart. */
export const aiStatsDaySchema = z
  .object({
    date: isoDate,
    ayatAttempts: count,
    ayatUncertain: count,
    wordAttempts: count,
    wordUncertain: count,
    fallbacks: count,
    escalationsOpened: count,
  })
  .strict();

/** The response of GET /api/v1/admin/ai-stats. */
export const aiStatsSchema = z
  .object({
    statsVersion: z.literal(AI_STATS_VERSION),
    from: isoDate,
    to: isoDate,
    generatedAt: z.string().datetime(),
    minGroupSize: z.literal(AI_STATS_MIN_GROUP_SIZE),
    ayat: aiStatsAyatSchema,
    words: aiStatsWordsSchema,
    escalations: aiStatsEscalationsSchema,
    teacherAgreement: aiStatsTeacherAgreementSchema,
    days: z.array(aiStatsDaySchema).max(AI_STATS_MAX_DAYS),
  })
  .strict();
export type AiStats = z.infer<typeof aiStatsSchema>;

/** The query of GET /api/v1/admin/ai-stats: both dates optional, UTC days, both included. */
export const aiStatsQuerySchema = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
  })
  .strict();
export type AiStatsQuery = z.infer<typeof aiStatsQuerySchema>;
