import { z } from "zod";
import {
  REPORT_REASONS,
  REPORT_TEXT_MAX,
  REPORT_TYPES,
  SUBJECT_MAX,
  TEACHER_REPORT_TYPES,
  TEACHER_TEXT_MAX,
  PROBLEM_MAX,
} from "../models/ContentReport.js";
import { objectId, oneOf, text } from "../../../shared/validationHelpers.js";

/** An optional text of a report. */
const note = (label) =>
  text(label).trim().max(REPORT_TEXT_MAX, `${label} must be at most ${REPORT_TEXT_MAX} characters`);

/** A report that is not about a piece of content. */
const generalReport = (types, max) =>
  z
    .object({
      type: oneOf("Type", types),
      problem: text("Problem").trim().max(PROBLEM_MAX).optional(),
      subject: text("Subject").trim().min(1).max(SUBJECT_MAX),
      description: text("Description")
        .trim()
        .min(1)
        .max(max, `Description must be at most ${max} characters`),
    })
    .strict()
    .refine((report) => report.type !== "other" || Boolean(report.problem), {
      message: "Describe the other problem",
      path: ["problem"],
    });

// POST /reports
export const parentReportSchema = generalReport(REPORT_TYPES, REPORT_TEXT_MAX);

// POST /teacher/reports
export const teacherReportSchema = generalReport(TEACHER_REPORT_TYPES, TEACHER_TEXT_MAX);

// POST /content/:id/reports
export const reportContentSchema = z
  .object({
    reason: oneOf("Reason", REPORT_REASONS),
    details: note("Details").default(""),
  })
  .strict()
  .refine((report) => report.reason !== "other" || report.details.length > 0, {
    message: "Say what is wrong",
    path: ["details"],
  });

// PATCH /content/reports/:reportId
const resolution = z
  .object({
    status: oneOf("Status", ["fixed", "dismissed"]),
    note: note("Note").default(""),
  })
  .strict();

// Resolve, dismiss, unpublish, or a note to the content's author. The report itself is no longer
// sent to the content admin (Mohammad, 2026-12-26).
export const decideReportSchema = z.union([
  resolution,
  z.strictObject({ action: z.literal("unpublish") }),
  z.strictObject({ action: z.literal("note"), note: note("Note").min(1, "Write a note") }),
]);
// GET /content/reports
export const listReportsQuery = z
  .object({
    status: oneOf("Status", ["open", "fixed", "dismissed"]).default("open"),
    contentId: objectId("contentId").optional(),
    before: objectId("before").optional(),
  })
  .strict();
