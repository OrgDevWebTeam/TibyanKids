import { z } from "zod";
import { SUBJECTS } from "../models/TeacherProfile.js";
import { GROUP_LIMITS } from "../models/GroupSession.js";
import { MEETING_URL } from "../services/meetingUrl.js";
import { AGE_BANDS } from "../../../shared/constants.js";
import { oneOf, text, whole } from "../../../shared/validationHelpers.js";
import { limited, filled } from "./teacherValidation.js";

// A group session always has its live link
const meetUrl = text("Link")
  .trim()
  .regex(MEETING_URL, "The link must look like https://meet.google.com/abc-defg-hij");

// POST /teacher/group-sessions
export const groupSessionSchema = z
  .object({
    title: filled("Title", GROUP_LIMITS.title),
    description: limited("Description", GROUP_LIMITS.description).default(""),
    subject: oneOf("Subject", SUBJECTS),
    ageBand: oneOf("Age band", AGE_BANDS).nullable().default(null),
    startsAt: z.iso
      .datetime({ offset: true, error: "Start must look like 2026-12-20T16:00:00+03:00" })
      .transform((value) => new Date(value)),
    minutes: whole("Length", GROUP_LIMITS.minMinutes, GROUP_LIMITS.maxMinutes),
    seats: whole("Seats", GROUP_LIMITS.minSeats, GROUP_LIMITS.maxSeats),
    meetingUrl: meetUrl,
  })
  .strict();

// PUT /teacher/group-sessions/:sessionId/meeting-link: changed, never removed
export const groupMeetingLinkSchema = z.object({ url: meetUrl }).strict();
