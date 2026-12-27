import { LEVELS } from "../../content/services/contentLevels.js";
import { z } from "zod";
import {
  ACCEPT_NOTE_MAX_LENGTH,
  PARENT_NOTE_MAX_LENGTH,
  TOPIC_MAX_LENGTH,
} from "../models/Booking.js";
import { SESSION_NOTE_MAX } from "../models/SessionNote.js";
import { MAX_WINDOWS } from "../models/TeacherAvailability.js";
import { SUBJECTS } from "../models/TeacherProfile.js";
import { MEETING_URL } from "../services/meetingUrl.js";
import {
  MAX_TEACHER_ERRORS,
  NOTE_DECISIONS,
  NOTE_SOURCES,
  TEACHER_COMMENT_MAX,
  TEACHER_ERROR_CODES,
} from "../services/noteRules.js";
import { LANGUAGES } from "../../../shared/constants.js";
import { objectId, oneOf, text, timeZoneName, whole } from "../../../shared/validationHelpers.js";

// "HH:MM" on the hour or the quarter hour. "24:00" is allowed as the end of a day.
const clock = (label) =>
  text(label).regex(
    /^(([01]\d|2[0-3]):(00|15|30|45)|24:00)$/,
    `${label} must look like 09:30, on the hour or a quarter past`,
  );

// The start of a lesson the parent types (Pick another time): any 5 minutes of the day
const lessonStart = (label) =>
  text(label).regex(
    /^([01]\d|2[0-3]):[0-5][05]$/,
    `${label} must look like 09:35, every 5 minutes`,
  );

const weekday = whole("Weekday", 0, 6);

// A calendar day, "YYYY-MM-DD" (impossible dates such as 2026-02-30 are refused)
const day = (label) => z.iso.date({ error: `${label} must look like 2026-12-01` });

// The date in /lessons/:date/cancel
export const lessonDateSchema = day("Date");

// Free text with a length limit, trimmed ("" is allowed: the field is left empty)
export const limited = (label, max) =>
  text(label).trim().max(max, `${label} must be at most ${max} characters`);
// A required short text
export const filled = (label, max) => limited(label, max).min(1, `${label} is required`);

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
    // The zone these hours are in. Left out: the teacher's saved one
    timeZone: timeZoneName("Time zone").optional(),
  })
  .strict();

export const createBookingSchema = z
  .object({
    teacherId: objectId("Teacher id"),
    weekday,
    start: lessonStart("Start"),
    // The teacher's zone the parent read this time in: 409 when the teacher has moved since
    timeZone: timeZoneName("Time zone").optional(),
    // The date of the first lesson, in the teacher's time zone, on that weekday. Left out: the next one
    startsOn: day("First lesson date").optional(),
    // null, or left out: the teacher decides
    topic: filled("Topic", TOPIC_MAX_LENGTH).nullable().default(null),
    // Left out: the teacher's only subject, when they teach one
    subject: oneOf("Subject", SUBJECTS).optional(),
    // For the teacher, about the child or the lesson
    parentNote: filled("Note", PARENT_NOTE_MAX_LENGTH).nullable().default(null),
  })
  .strict();

// ?status=open|closed (default open), text only (BE-10). ?source= one source, or several with
// commas (uncertain_ayah,retry_limit)
export const listNotesQuery = z
  .object({
    status: oneOf("Status", ["open", "closed"]).default("open"),
    source: z
      .string({ error: "Source must be text" })
      .transform((text) => text.split(","))
      .pipe(z.array(oneOf("Source", NOTE_SOURCES)))
      .optional(),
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
    // For the parent to read. An empty box is the same as no comment.
    comment: text("Comment")
      .trim()
      .max(TEACHER_COMMENT_MAX, `Comment must be at most ${TEACHER_COMMENT_MAX} characters`)
      .optional(),
  })
  .strict();

/** The teacher says a child knows a surah by heart, or takes it back. */
export const memorizedSurahSchema = z.object({ memorized: z.boolean() }).strict();

export const assignLevelSchema = z.object({ level: z.enum(LEVELS) }).strict();

export const levelUpConfirmationSchema = z
  .object({
    // The Quran planet's level, unless the Arabic planet's is named
    track: z.enum(["quran", "arabic"]).optional(),
    currentLevel: whole("Current level", 0, 4),
    confirm: z.literal(true),
  })
  .strict();

// GET /teacher/lessons/past: an optional range of days. The controller fills in the default
// (the last 28 days) and checks the order and the length.
export const pastLessonsQuerySchema = z
  .object({ from: day("from").optional(), to: day("to").optional() })
  .strict();

// PUT /children/:id/review-teacher
export const reviewTeacherSchema = z
  .object({ subject: oneOf("Subject", SUBJECTS), teacherId: objectId("Teacher id") })
  .strict();

// PATCH /teacher/settings: only the settings sent change. The web app sends the device's time zone.
export const teacherSettingsSchema = z
  .object({
    locale: oneOf("Language", LANGUAGES).optional(),
    timeZone: timeZoneName("Time zone").optional(),
  })
  .strict()
  .refine((settings) => Object.keys(settings).length > 0, "Send at least one setting");

// PUT .../meeting-link. null removes the link.
export const meetingLinkSchema = z
  .object({
    url: text("Link")
      .trim()
      .regex(MEETING_URL, "The link must look like https://meet.google.com/abc-defg-hij")
      .nullable(),
  })
  .strict();

// PUT /teacher/bookings/:bookingId/lessons/:date/topic: null removes it
export const lessonTopicSchema = z
  .object({ topic: filled("Topic", TOPIC_MAX_LENGTH).nullable() })
  .strict();

// The teacher's note about a session, and the parent's reply
// The notes the parent saw, as many as one answer of past sessions shows
export const readSessionNotesSchema = z
  .object({
    noteIds: z
      .array(z.string().regex(/^[0-9a-f]{24}$/i, "Note id is not valid"))
      .min(1, "Note ids are required")
      .max(100, "Send 100 notes at most"),
  })
  .strict();

// PATCH /teacher/bookings/:bookingId/accept: a title and a live link, and a note if the teacher wants
export const acceptBookingSchema = z
  .object({
    title: filled("Title", TOPIC_MAX_LENGTH),
    url: text("Link")
      .trim()
      .regex(MEETING_URL, "The link must look like https://meet.google.com/abc-defg-hij"),
    note: limited("Note", ACCEPT_NOTE_MAX_LENGTH).nullable().default(null),
  })
  .strict();

export const sessionNoteSchema = z.object({ text: filled("Text", SESSION_NOTE_MAX) }).strict();
