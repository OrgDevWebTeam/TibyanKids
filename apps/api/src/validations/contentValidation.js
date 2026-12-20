import { contentMaterialInputSchema } from "./contentMaterialValidation.js";
import { z } from "zod";
import { AGE_BANDS, DOMAINS, LANGUAGES } from "../constants/index.js";
import {
  CONTENT_STATUSES,
  REVIEW_NOTES_MAX,
  REVIEW_NOTE_MAX_LENGTH,
} from "../content/reviewRules.js";
import { CHALLENGE_TYPE, EDITOR_LIMITS } from "../content/editorLimits.js";
import { text, objectId, oneOf, whole } from "./helpers.js";
import { LEVELS, levelName } from "../content/contentLevels.js";
import { FAITH_SOURCES, MANNERS_PLACES, PLANET_TEXT_MAX } from "../content/planetLessons.js";

// One sentence in English and Arabic; null empties a side. A draft may leave it out.
const bothLanguages = (label) =>
  z
    .object({
      en: text(label)
        .trim()
        .min(1, `${label} cannot be empty`)
        .max(PLANET_TEXT_MAX, `${label} is too long`)
        .nullable(),
      ar: text(`Arabic ${label.toLowerCase()}`)
        .trim()
        .min(1, `Arabic ${label.toLowerCase()} cannot be empty`)
        .max(PLANET_TEXT_MAX, `Arabic ${label.toLowerCase()} is too long`)
        .nullable(),
    })
    .partial()
    .strict();

const TYPES = ["lesson", "story", "activity", "quran_task", "task"];

const contentFields = {
  title: text("Title").trim().min(1, "Title is required").max(200, "Title is too long"),
  // null takes the questions away ("Leave challenges out")
  material: contentMaterialInputSchema.nullable(),
  type: oneOf("Type", TYPES),
  description: text("Description").trim().max(2000, "Description is too long"),
  ageBand: oneOf("Age band", AGE_BANDS),
  language: oneOf("Language", LANGUAGES),
  domain: oneOf("Domain", DOMAINS),
  // A name; an older client's number (1 to 5) is read as its name
  level: z.preprocess(levelName, oneOf("Level", LEVELS)),
  estimatedMinutes: whole("Estimated minutes", 1, 240),
  competencies: z
    .array(objectId("Competency id"), { error: "Competencies must be a list" })
    .max(20, "At most 20 competencies"),
  pillars: z
    .array(oneOf("Pillar", DOMAINS), { error: "Pillars must be a list" })
    .min(1, "Choose at least one pillar")
    .refine((pillars) => new Set(pillars).size === pillars.length, {
      message: "Each pillar can appear only once",
    }),
  outcomes: z
    .array(
      text("Outcome")
        .trim()
        .min(1, "An outcome cannot be empty")
        .max(
          EDITOR_LIMITS.outcomeLength,
          `An outcome must be at most ${EDITOR_LIMITS.outcomeLength} characters`,
        ),
      { error: "Outcomes must be a list" },
    )
    .max(EDITOR_LIMITS.outcomes, `At most ${EDITOR_LIMITS.outcomes} outcomes`),
  // null empties the challenge, the task text or the date
  challenge: z
    .object({
      // Ola's Content editor shows only the question, so the kind may be left out
      type: text("Challenge type").regex(CHALLENGE_TYPE, "Challenge type is not valid").optional(),
      question: text("Question")
        .trim()
        .min(1, "The question cannot be empty")
        .max(
          EDITOR_LIMITS.questionLength,
          `The question must be at most ${EDITOR_LIMITS.questionLength} characters`,
        ),
    })
    .strict()
    .nullable(),
  taskText: text("Task text")
    .trim()
    .min(1, "The task text cannot be empty")
    .max(
      EDITOR_LIMITS.taskTextLength,
      `The task text must be at most ${EDITOR_LIMITS.taskTextLength} characters`,
    )
    .nullable(),
  taskDate: z.iso.date({ error: "Task date must be a real day, like 2026-12-14" }).nullable(),
  daily: z.boolean({ error: "Daily must be true or false" }),
  // The Arabic side; null empties a part. A draft may leave it out.
  arabic: z
    .object({
      title: text("Arabic title")
        .trim()
        .min(1, "The Arabic title cannot be empty")
        .max(200, "The Arabic title is too long")
        .nullable(),
      taskText: text("Arabic task text")
        .trim()
        .min(1, "The Arabic task text cannot be empty")
        .max(
          EDITOR_LIMITS.taskTextLength,
          `The Arabic task text must be at most ${EDITOR_LIMITS.taskTextLength} characters`,
        )
        .nullable(),
      challengeQuestion: text("Arabic question")
        .trim()
        .min(1, "The Arabic question cannot be empty")
        .max(
          EDITOR_LIMITS.questionLength,
          `The Arabic question must be at most ${EDITOR_LIMITS.questionLength} characters`,
        )
        .nullable(),
    })
    .partial()
    .strict(),
  reviewRequired: z.boolean({ error: "Review required must be true or false" }),
  // A planet lesson's card (src/content/planetLessons.js). Its video is uploaded on its own.
  faith: z
    .object({
      source: z.enum(FAITH_SOURCES, { error: "The source is not valid" }).nullable(),
      reference: text("Reference")
        .trim()
        .min(1, "The reference cannot be empty")
        .max(200, "The reference is too long")
        .nullable(),
      learns: bothLanguages("What the child learns"),
    })
    .partial()
    .strict(),
  manners: z
    .object({
      place: z.enum(MANNERS_PLACES, { error: "The place is not valid" }).nullable(),
      situation: bothLanguages("Situation"),
      goodManner: bothLanguages("Good manner"),
    })
    .partial()
    .strict(),
};

export const createContentSchema = z
  .object(contentFields)
  .partial()
  .extend({
    title: contentFields.title,
    type: contentFields.type,
    ageBand: contentFields.ageBand,
    domain: contentFields.domain,
  })
  .strict()
  .refine(({ domain, pillars }) => !pillars || pillars.includes(domain), {
    message: "The pillars must include the main domain",
    path: ["pillars"],
  })
  // A mission and a story have no level and no time, and a planet lesson no time (Ola's Add content)
  .refine(({ type, level }) => type === "task" || type === "story" || level !== undefined, {
    message: "Level is required",
    path: ["level"],
  })
  .refine(
    ({ type, estimatedMinutes, faith, manners }) =>
      type === "task" ||
      type === "story" ||
      faith !== undefined ||
      manners !== undefined ||
      estimatedMinutes !== undefined,
    { message: "Estimated minutes is required", path: ["estimatedMinutes"] },
  );

export const updateContentSchema = z
  .object(contentFields)
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update",
  });

// A reviewer rejects content: one note for each thing to fix, so the author knows what to change
export const rejectContentSchema = z
  .object({
    notes: z
      .array(
        text("Note")
          .trim()
          .min(1, "A note cannot be empty")
          .max(
            REVIEW_NOTE_MAX_LENGTH,
            `A note must be at most ${REVIEW_NOTE_MAX_LENGTH} characters`,
          ),
        { error: "Notes must be a list" },
      )
      .min(1, "Write at least one note")
      .max(REVIEW_NOTES_MAX, `At most ${REVIEW_NOTES_MAX} notes`),
  })
  .strict();

// GET /content/:id/history
export const contentHistoryQuery = z.object({ before: objectId("before").optional() }).strict();

// Choosing the reviewer. null takes the choice away.
export const assignReviewerSchema = z
  .object({ reviewerId: objectId("Reviewer id").nullable() })
  .strict();

/** "Last edited": today, this week or this month, counted back from now. */
export const EDITED_WITHIN_DAYS = [1, 7, 30];

export const listContentQuery = z.object({
  // A parent asks for what suits one of their children (API-006)
  childId: objectId("childId").optional(),
  type: oneOf("Type", TYPES).optional(),
  ageBand: oneOf("Age band", AGE_BANDS).optional(),
  language: oneOf("Language", LANGUAGES).optional(),
  domain: oneOf("Domain", DOMAINS).optional(),
  // Planets Content (tibyan v2, "content admin"): Faith and Manners together, "faith,character"
  domains: z
    .string()
    .transform((value) => [...new Set(value.split(","))])
    .pipe(z.array(oneOf("Domain", DOMAINS)).min(1).max(DOMAINS.length))
    .optional(),
  status: oneOf("Status", CONTENT_STATUSES).optional(),
  // Drafts (tibyan v2, "content admin" · 13 · Drafts): only what the signed-in person made
  mine: z.enum(["true"], { error: "Mine can only be true" }).optional(),
  // The content team's list (tibyan v2, "content admin" · Content): a title or a code, the level,
  // a competency (one of the pillars), edited in the last days, and the newest edit first.
  search: z.string().trim().min(1).max(100, "Search can be at most 100 characters").optional(),
  level: oneOf("Level", LEVELS).optional(),
  pillar: oneOf("Competency", DOMAINS).optional(),
  editedWithinDays: z.coerce
    .number({ error: "Days must be a number" })
    .int()
    .refine((days) => EDITED_WITHIN_DAYS.includes(days), "Days must be 1, 7 or 30")
    .optional(),
  sort: oneOf("Sort", ["created", "edited"]).default("created"),
  page: z.coerce.number({ error: "Page must be a number" }).int().min(1).default(1),
  limit: z.coerce
    .number({ error: "Limit must be a number" })
    .int()
    .min(1)
    .max(100, "Limit can be at most 100")
    .default(20),
});

// In review (tibyan v2, "content admin" · In review, 434-166809): what the signed-in person sent
// to review. A tab (All, In review, Approved, Rejected), the type, a title or code, and sent in the
// last days. docs/contracts/content-in-review.md
export const SENT_TABS = ["all", "in_review", "approved", "rejected"];

export const sentContentQuery = z.object({
  tab: oneOf("Tab", SENT_TABS).default("all"),
  type: oneOf("Type", TYPES).optional(),
  domain: oneOf("Domain", DOMAINS).optional(),
  search: z.string().trim().min(1).max(100, "Search can be at most 100 characters").optional(),
  submittedWithinDays: z.coerce
    .number({ error: "Days must be a number" })
    .int()
    .refine((days) => EDITED_WITHIN_DAYS.includes(days), "Days must be 1, 7 or 30")
    .optional(),
  page: z.coerce.number({ error: "Page must be a number" }).int().min(1).default(1),
  limit: z.coerce
    .number({ error: "Limit must be a number" })
    .int()
    .min(1)
    .max(100, "Limit can be at most 100")
    .default(20),
});

// GET /content/:id. A parent can say which child it is for, and then only gets content that
// suits the child (API-006).
export const contentChildQuery = z.object({ childId: objectId("childId").optional() });
