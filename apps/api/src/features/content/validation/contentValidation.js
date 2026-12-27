import { contentMaterialInputSchema } from "./contentMaterialValidation.js";
import { z } from "zod";
import { AGE_BANDS, DOMAINS, LANGUAGES } from "../../../shared/constants.js";
import {
  CONTENT_STATUSES,
  REVIEW_NOTES_MAX,
  REVIEW_NOTE_MAX_LENGTH,
} from "../services/reviewRules.js";
import { CHALLENGE_TYPE, EDITOR_LIMITS } from "../services/editorLimits.js";
import { text, objectId, oneOf, whole } from "../../../shared/validationHelpers.js";
import { MAX_TASK_DAYS } from "../../tasks/services/familyLoopRules.js";
import { LEVELS, levelName } from "../services/contentLevels.js";
import { FAITH_SOURCES, MANNERS_PLACES, PLANET_TEXT_MAX } from "../services/planetLessons.js";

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
  // null: a family task, which is on no planet
  domain: oneOf("Domain", DOMAINS).nullable(),
  // A name; an older client's number (1 to 5) is read as its name
  // null: a task for every level
  level: z.preprocess(levelName, oneOf("Level", LEVELS).nullable()),
  estimatedMinutes: whole("Estimated minutes", 1, 240),
  competencies: z
    .array(objectId("Competency id"), { error: "Competencies must be a list" })
    .max(20, "At most 20 competencies"),
  pillars: z
    .array(oneOf("Pillar", DOMAINS), { error: "Pillars must be a list" })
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
  // A task's plan (Add content · Task): its days, or once for a new child, for these age bands, and
  // the content that finishes it (null: a parent confirms it)
  taskDates: z
    .array(z.iso.date({ error: "Each day must be a real day, like 2026-12-14" }), {
      error: "Days must be a list",
    })
    .max(MAX_TASK_DAYS, `At most ${MAX_TASK_DAYS} days`),
  starter: z.boolean({ error: "Starter must be true or false" }),
  ageBands: z
    .array(oneOf("Age band", AGE_BANDS), { error: "Age bands must be a list" })
    .min(1, "Choose at least one age band")
    .max(AGE_BANDS.length),
  // A story's levels (Building a Story): one, several or all of them
  levels: z
    .array(oneOf("Level", LEVELS), { error: "Levels must be a list" })
    .min(1, "Choose at least one level")
    .max(LEVELS.length),
  link: z
    .discriminatedUnion("kind", [
      z.object({ kind: z.literal("content"), contentRoot: objectId("Content id") }).strict(),
      z.object({ kind: z.enum(["quran", "arabic"]) }).strict(),
    ])
    .nullable(),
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
      // In the order of `outcomes`; "" is one not written yet
      outcomes: z
        .array(
          text("Arabic outcome")
            .trim()
            .max(
              EDITOR_LIMITS.outcomeLength,
              `An Arabic outcome must be at most ${EDITOR_LIMITS.outcomeLength} characters`,
            ),
          { error: "Arabic outcomes must be a list" },
        )
        .max(EDITOR_LIMITS.outcomes, `At most ${EDITOR_LIMITS.outcomes} outcomes`),
    })
    .partial()
    .strict(),
  reviewRequired: z.boolean({ error: "Review required must be true or false" }),
  // A planet lesson's card (src/features/content/services/planetLessons.js). Its video is uploaded on its own.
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
  // The mission after a planet lesson; null takes it away
  mission: z
    .object({ title: bothLanguages("Task title"), task: bothLanguages("Task") })
    .partial()
    .strict()
    .nullable(),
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
  // Building a Story: a story is always on the Story planet
  .refine(({ type, domain }) => type !== "story" || domain === "future_skills", {
    message: "A story is always on the Story planet",
    path: ["domain"],
  })
  .refine(({ type, domain }) => type === "task" || domain !== null, {
    message: "Only a task can be on no planet",
    path: ["domain"],
  })
  .refine(({ domain, pillars }) => !pillars || domain === null || pillars.includes(domain), {
    message: "The pillars must include the main domain",
    path: ["pillars"],
  })
  // A mission and a story have no level and no time, and a planet lesson no time (Ola's Add content)
  .refine(({ type, level }) => type === "task" || type === "story" || Boolean(level), {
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
  .object({
    ...contentFields,
    // null takes the card away: the lesson moves to the other planet
    faith: contentFields.faith.nullable(),
    manners: contentFields.manners.nullable(),
  })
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

// POST /content/translate: what the author wrote, for the other language
export const translateSchema = z
  .object({
    from: oneOf("Language", LANGUAGES),
    to: oneOf("Language", LANGUAGES),
    texts: z
      .array(text("Text").trim().min(1, "A text cannot be empty").max(500, "A text is too long"), {
        error: "Texts must be a list",
      })
      .min(1, "Send at least one text")
      .max(200, "At most 200 texts"),
  })
  .strict()
  .refine(({ from, to }) => from !== to, { message: "Choose two languages", path: ["to"] });

// PATCH /content/:id/texts: the reviewer's wording in both languages
export const contentTextsSchema = z
  .object({
    texts: z
      .array(
        z
          .object({
            key: text("Key").max(60),
            en: text("English text").trim().min(1, "The English text cannot be empty").max(500),
            ar: text("Arabic text").trim().min(1, "The Arabic text cannot be empty").max(500),
          })
          .strict(),
        { error: "Texts must be a list" },
      )
      .min(1)
      .max(200),
  })
  .strict();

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
  // The Content page: what is published, waiting or sent back, together ("published,in_review")
  statuses: z
    .string()
    .transform((value) => [...new Set(value.split(","))])
    .pipe(z.array(oneOf("Status", CONTENT_STATUSES)).min(1).max(CONTENT_STATUSES.length))
    .optional(),
  // Tasks and family tasks apart: "true" is only the tasks on no planet, "false" only the others
  family: z.enum(["true", "false"], { error: "Family must be true or false" }).optional(),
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
  // Tasks and family tasks apart: "true" is only the tasks on no planet, "false" only the others
  family: z.enum(["true", "false"], { error: "Family must be true or false" }).optional(),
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
