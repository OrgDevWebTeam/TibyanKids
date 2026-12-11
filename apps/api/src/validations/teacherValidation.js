import { z } from "zod";
import { MAX_WINDOWS } from "../Models/TeacherAvailability.js";
import {
  MAX_TEACHER_ERRORS,
  NOTE_DECISIONS,
  NOTE_SOURCES,
  TEACHER_ERROR_CODES,
} from "../notes/noteRules.js";
import { objectId, oneOf, text, whole } from "./helpers.js";

// "HH:MM" on the hour or the quarter hour. "24:00" is allowed as the end of a day.
const clock = (label) =>
  text(label).regex(
    /^(([01]\d|2[0-3]):(00|15|30|45)|24:00)$/,
    `${label} must look like 09:30, on the hour or a quarter past`,
  );

const weekday = whole("Weekday", 0, 6);

// A calendar day, "YYYY-MM-DD" (impossible dates such as 2026-02-30 are refused)
const day = (label) => z.iso.date({ error: `${label} must look like 2026-12-01` });

export const createAssignmentSchema = z
  .object({ teacherId: objectId("Teacher id"), childId: objectId("Child id") })
  .strict();

// Query: ?teacherId=&childId=&status=, all optional, text only
export const listAssignmentsQuery = z
  .object({
    teacherId: objectId("Teacher id").optional(),
    childId: objectId("Child id").optional(),
    status: oneOf("Status", ["active", "ended"]).optional(),
  })
  .strict();

export const availabilitySchema = z
  .object({
    windows: z
      .array(z.object({ weekday, start: clock("Start"), end: clock("End") }).strict(), {
        error: "Windows must be a list",
      })
      .max(MAX_WINDOWS, `At most ${MAX_WINDOWS} windows`),
  })
  .strict();

export const createBookingSchema = z
  .object({ teacherId: objectId("Teacher id"), weekday, start: clock("Start") })
  .strict();

// ?status=open|closed (default open), text only (BE-10)
export const listNotesQuery = z
  .object({
    status: oneOf("Status", ["open", "closed"]).default("open"),
    source: oneOf("Source", NOTE_SOURCES).optional(),
    childId: objectId("Child id").optional(),
  })
  .strict();

export const noteDecisionSchema = z
  .object({
    decision: oneOf("Decision", NOTE_DECISIONS),
    // With needs_practice only: which word, and which mistake (teacher_annotation_guide.md §2)
    errors: z
      .array(
        z
          .object({ wordIndex: whole("Word", 1, 100), code: oneOf("Code", TEACHER_ERROR_CODES) })
          .strict(),
        { error: "Errors must be a list" },
      )
      .max(MAX_TEACHER_ERRORS, `At most ${MAX_TEACHER_ERRORS} errors`)
      .optional(),
  })
  .strict();

export const levelUpConfirmationSchema = z
  .object({
    currentLevel: whole("Current level", 0, 4),
    confirm: z.literal(true),
  })
  .strict();

// GET /teacher/lessons/past: an optional range of days. The controller fills in the default
// (the last 28 days) and checks the order and the length.
export const pastLessonsQuerySchema = z
  .object({ from: day("from").optional(), to: day("to").optional() })
  .strict();
