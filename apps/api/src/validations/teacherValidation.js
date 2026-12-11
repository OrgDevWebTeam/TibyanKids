import { z } from "zod";
import { MAX_WINDOWS } from "../Models/TeacherAvailability.js";
import { PROFILE_LIMITS, SUBJECTS } from "../Models/TeacherProfile.js";
import {
  MAX_TEACHER_ERRORS,
  NOTE_DECISIONS,
  NOTE_SOURCES,
  TEACHER_ERROR_CODES,
} from "../notes/noteRules.js";
import { countryCode, objectId, oneOf, text, whole } from "./helpers.js";

// "HH:MM" on the hour or the quarter hour. "24:00" is allowed as the end of a day.
const clock = (label) =>
  text(label).regex(
    /^(([01]\d|2[0-3]):(00|15|30|45)|24:00)$/,
    `${label} must look like 09:30, on the hour or a quarter past`,
  );

const weekday = whole("Weekday", 0, 6);

// A calendar day, "YYYY-MM-DD" (impossible dates such as 2026-02-30 are refused)
const day = (label) => z.iso.date({ error: `${label} must look like 2026-12-01` });

// Free text with a length limit, trimmed ("" is allowed: the field is left empty)
const limited = (label, max) =>
  text(label).trim().max(max, `${label} must be at most ${max} characters`);
// A required short text
const filled = (label, max) => limited(label, max).min(1, `${label} is required`);
// A month, "YYYY-MM"
const month = (label) =>
  text(label).regex(/^\d{4}-(0[1-9]|1[0-2])$/, `${label} must look like 2020-09`);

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

// PUT /teacher/profile: the whole profile. A field left out is saved empty, so the profile is
// always exactly what the teacher's screen sent.
export const teacherProfileSchema = z
  .object({
    city: limited("City", PROFILE_LIMITS.city).default(""),
    country: countryCode("Country").nullable().default(null),
    nationality: countryCode("Nationality").nullable().default(null),
    languages: z
      .array(
        text("Language")
          .trim()
          .toLowerCase()
          .regex(/^[a-z]{2}$/, "A language must be a two-letter code, for example ar"),
      )
      .max(PROFILE_LIMITS.languages, `At most ${PROFILE_LIMITS.languages} languages`)
      .refine((list) => new Set(list).size === list.length, "Each language only once")
      .default([]),
    subjects: z
      .array(
        z
          .object({
            subject: oneOf("Subject", SUBJECTS),
            description: limited("Description", PROFILE_LIMITS.subjectDescription).default(""),
          })
          .strict(),
      )
      .refine(
        (list) => new Set(list.map((item) => item.subject)).size === list.length,
        "Each subject only once",
      )
      .default([]),
    bio: limited("Bio", PROFILE_LIMITS.bio).default(""),
    experiences: z
      .array(
        z
          .object({
            title: filled("Title", PROFILE_LIMITS.itemText),
            place: filled("Place", PROFILE_LIMITS.itemText),
            from: month("From"),
            to: month("To").nullable().default(null),
            current: z.boolean().default(false),
          })
          .strict()
          .refine(
            (item) => (item.current ? item.to === null : item.to !== null && item.to >= item.from),
            "An experience ends after it starts, or is marked as current",
          ),
      )
      .max(PROFILE_LIMITS.experiences, `At most ${PROFILE_LIMITS.experiences} experiences`)
      .default([]),
    qualifications: z
      .array(
        z
          .object({
            name: filled("Name", PROFILE_LIMITS.itemText),
            institution: filled("Institution", PROFILE_LIMITS.itemText),
          })
          .strict(),
      )
      .max(PROFILE_LIMITS.qualifications, `At most ${PROFILE_LIMITS.qualifications} qualifications`)
      .default([]),
  })
  .strict();
