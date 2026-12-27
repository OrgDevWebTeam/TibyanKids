import { z } from "zod";
import {
  FAMILY_LOOP_RULES,
  OBSERVATION_STATUSES,
  PLANET_TASK_DOMAINS,
  REFLECTION_CHOICES,
} from "../services/familyLoopRules.js";
import { objectId, oneOf, text } from "../../../shared/validationHelpers.js";

// A parent's observation of a task.
export const observeTaskSchema = z
  .object({
    status: oneOf("Status", OBSERVATION_STATUSES),
    note: text("Note")
      .trim()
      .max(
        FAMILY_LOOP_RULES.NOTE_MAX_LENGTH,
        `Note must be at most ${FAMILY_LOOP_RULES.NOTE_MAX_LENGTH} characters`,
      )
      .optional()
      .transform((note) => note || undefined),
    clientObservationId: text("clientObservationId")
      .trim()
      .min(1, "clientObservationId cannot be empty")
      .max(100, "clientObservationId is too long")
      .optional(),
  })
  .strict();

// Marking a suggestion done takes no body.
export const finishSuggestionSchema = z.object({}).strict().optional();

// The child's reflection.
export const reflectTaskSchema = z
  .object({
    choice: oneOf("Choice", REFLECTION_CHOICES),
  })
  .strict();

// The planet whose lesson the child finished, by its domain. The Story planet gives its own task.
export const planetTaskSchema = z
  .object({
    domain: oneOf("Domain", PLANET_TASK_DOMAINS),
    // The lesson just finished: its own mission comes first
    lessonId: objectId("Lesson id").optional(),
  })
  .strict();

// Optional weekly filtering.
const weekDate = z.iso.date().optional();

export const childTasksQuery = z
  .object({
    week: weekDate,
  })
  .strict();

export const tasksQuery = z
  .object({
    childId: objectId("childId"),
    week: weekDate,
  })
  .strict();

export const additionalNoteSchema = z
  .object({
    note: z.string().trim().min(1).max(FAMILY_LOOP_RULES.NOTE_MAX_LENGTH),
  })
  .strict();
