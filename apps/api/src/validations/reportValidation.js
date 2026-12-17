import { z } from "zod";
import {
  REPORT_REASONS,
  REPORT_TEXT_MAX,
  REPORT_TYPES,
  SUBJECT_MAX,
  PROBLEM_MAX,
} from "../Models/ContentReport.js";
import { objectId, oneOf, text } from "./helpers.js";

const note = (label) =>
  text(label).trim().max(REPORT_TEXT_MAX, `${label} must be at most ${REPORT_TEXT_MAX} characters`);

// POST /reports
export const parentReportSchema = z
  .object({
    type: oneOf("Type", REPORT_TYPES),
    problem: text("Problem").trim().max(PROBLEM_MAX).optional(),
    subject: text("Subject").trim().min(1).max(SUBJECT_MAX),
    description: note("Description").min(1),
  })
  .strict()
  .refine((report) => report.type !== "other" || Boolean(report.problem), {
    message: "Describe the other problem",
    path: ["problem"],
  });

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

export const decideReportSchema = z.union([
  resolution,
  z.strictObject({ action: z.enum(["forward", "unpublish"]) }),
]);
// GET /content/reports
export const listReportsQuery = z
  .object({
    status: oneOf("Status", ["open", "fixed", "dismissed"]).default("open"),
    contentId: objectId("contentId").optional(),
    before: objectId("before").optional(),
  })
  .strict();
