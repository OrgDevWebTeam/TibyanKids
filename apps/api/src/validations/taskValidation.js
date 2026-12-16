import { z } from "zod";
import {
  FAMILY_LOOP_RULES,
  OBSERVATION_STATUSES,
  REFLECTION_CHOICES,
} from "../tasks/familyLoopRules.js";
import { objectId, oneOf, text } from "./helpers.js";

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

// The child's reflection.
export const reflectTaskSchema = z
  .object({
    choice: oneOf("Choice", REFLECTION_CHOICES),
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
