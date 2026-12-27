// What a teacher prepares after a session, the note and the video, stays a draft that they can still
// change until they submit it to the parent (Mohammad, 2026-12-25). Nothing changes it after that.
// What was sent before there were drafts has no `draft` field, so it counts as submitted.
import AppError from "../../../shared/AppError.js";

/** The filter of what the parent may see. */
export const SUBMITTED = { draft: { $ne: true } };
/** The filter of what the teacher may still change. */
export const DRAFT = { draft: true };

/** The error when it was already sent to the parent. */
export const alreadySubmitted = (what) =>
  new AppError(409, `This ${what} was already submitted to the parent`, "already_submitted");
