import { z } from "zod";
import { REPORT_TEXT_MAX } from "../../content/models/ContentReport.js";

const version = z.number().int().nonnegative();

export const reportsQuery = z.strictObject({
  days: z.enum(["7", "30", "90"]).default("30").transform(Number),
  search: z.string().trim().max(100).optional(),
  role: z.enum(["parent", "teacher"]).optional(),
  // Without a status: every report. active: new and in progress
  status: z.enum(["active", "new", "in_progress", "resolved", "dismissed"]).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(6),
});
export const assignReport = z.strictObject({
  version,
  owner: z
    .string()
    .regex(/^[a-f0-9]{24}$/i)
    .toLowerCase(),
});
export const resolveReport = z.strictObject({
  version,
  note: z.string().trim().min(1).max(REPORT_TEXT_MAX),
});
export const dismissReport = z.strictObject({ version });
