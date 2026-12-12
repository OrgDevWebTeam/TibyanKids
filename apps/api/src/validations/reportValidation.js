import { z } from "zod";
import { REPORT_REASONS, REPORT_TEXT_MAX } from "../Models/ContentReport.js";
import { objectId, oneOf, text } from "./helpers.js";

const note = (label) =>
  text(label).trim().max(REPORT_TEXT_MAX, `${label} must be at most ${REPORT_TEXT_MAX} characters`);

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
export const decideReportSchema = z
  .object({
    status: oneOf("Status", ["fixed", "dismissed"]),
    note: note("Note").default(""),
  })
  .strict();

// GET /content/reports
export const listReportsQuery = z
  .object({
    status: oneOf("Status", ["open", "fixed", "dismissed"]).default("open"),
    contentId: objectId("contentId").optional(),
    before: objectId("before").optional(),
  })
  .strict();
