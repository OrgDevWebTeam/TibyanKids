import { z } from "zod";

// Why a teacher opens a child's progress. A fixed list: typed text can name a child, and the log is forever.
export const ACCESS_REASONS = Object.freeze([
  "lesson_preparation",
  "progress_review",
  "parent_question",
  "support_request",
  "child_safety",
]);

// POST /teacher/children/:childId/access
export const progressAccessSchema = z.strictObject({ reason: z.enum(ACCESS_REASONS) });
