import { z } from "zod";
import {
  AGE_BANDS,
  CONTENT_STATUSES,
  DOMAINS,
  LANGUAGES,
  REVIEW_NOTES_MAX,
  REVIEW_NOTE_MAX_LENGTH,
} from "../constants/index.js";
import { text, objectId, oneOf, whole } from "./helpers.js";

const TYPES = ["lesson", "story", "activity", "quran_task", "task"];

const contentFields = {
  title: text("Title").trim().min(1, "Title is required").max(200, "Title is too long"),
  type: oneOf("Type", TYPES),
  description: text("Description").trim().max(2000, "Description is too long"),
  ageBand: oneOf("Age band", AGE_BANDS),
  language: oneOf("Language", LANGUAGES),
  domain: oneOf("Domain", DOMAINS),
  level: whole("Level", 1, 5),
  estimatedMinutes: whole("Estimated minutes", 1, 240),
  competencies: z
    .array(objectId("Competency id"), { error: "Competencies must be a list" })
    .max(20, "At most 20 competencies"),
  reviewRequired: z.boolean({ error: "Review required must be true or false" }),
};

export const createContentSchema = z
  .object(contentFields)
  .partial()
  .extend({
    title: contentFields.title,
    type: contentFields.type,
    ageBand: contentFields.ageBand,
    domain: contentFields.domain,
    level: contentFields.level,
    estimatedMinutes: contentFields.estimatedMinutes,
  })
  .strict();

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

// Choosing the reviewer. null takes the choice away.
export const assignReviewerSchema = z
  .object({ reviewerId: objectId("Reviewer id").nullable() })
  .strict();

export const listContentQuery = z.object({
  // A parent asks for what suits one of their children (API-006)
  childId: objectId("childId").optional(),
  type: oneOf("Type", TYPES).optional(),
  ageBand: oneOf("Age band", AGE_BANDS).optional(),
  language: oneOf("Language", LANGUAGES).optional(),
  domain: oneOf("Domain", DOMAINS).optional(),
  status: oneOf("Status", CONTENT_STATUSES).optional(),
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
