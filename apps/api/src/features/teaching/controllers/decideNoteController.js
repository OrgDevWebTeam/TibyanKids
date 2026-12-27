import AppError from "../../../shared/AppError.js";
import ArabicAttempt from "../../arabic/models/ArabicAttempt.js";
import QuranAttempt from "../../quran/models/QuranAttempt.js";
import TeacherNote from "../models/TeacherNote.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { refreshLearnerProfile } from "../../progress/services/learnerProfile.js";
import { attemptDecisionFor, categoryOf, decisionsFor, subjectOf } from "../services/noteRules.js";
import { discardVoice } from "../../../shared/storage/recordingRemoval.js";
import { dropVoiceFile, keepVoice } from "../../../shared/storage/voiceFiles.js";
import Child from "../../children/models/Child.js";
import { show, findMyNote } from "./teacherNoteController.js";

/** What is wrong with a decision for this note, as { field, message }, or null. */
function problemOf({ body, file }, note, errors) {
  const decisions = decisionsFor(note.source);
  if (!decisions.includes(String(body.decision))) {
    return { field: "decision", message: `Must be one of: ${decisions.join(", ")}` };
  }
  if (errors.length > 0 && String(body.decision) !== "needs_practice") {
    return { field: "errors", message: "Only with needs_practice" };
  }
  // The codes are the recitation's
  if (errors.length > 0 && subjectOf(note.source) === "arabic") {
    return { field: "errors", message: "Only for a recitation" };
  }
  // The parent sees the reviews of recitations only, so nobody would read it
  const forNobody = body.comment ? "comment" : file ? "audio" : null;
  if (forNobody && !note.attemptId) {
    return { field: forNobody, message: "Only for the review of a recitation" };
  }
  return null;
}

/** Closes the note while it is still open; null when another teacher or tab was first. */
async function closeNote(note, changes, voice) {
  try {
    const closed = await TeacherNote.findOneAndUpdate(
      { _id: note._id, status: "open" },
      { $set: { status: "closed", ...changes, ...(voice && { voice }) } },
      { returnDocument: "after" },
    );
    if (!closed && voice) await dropVoiceFile(voice);
    return closed;
  } catch (error) {
    if (voice) await dropVoiceFile(voice);
    throw error;
  }
}

/** Puts the teacher's decision on the attempt, in place of the model's. */
async function decideAttempt(note, childId, { decision, errors, decidedAt }) {
  const teacherDecision = attemptDecisionFor(decision);
  const attempt = { _id: note.attemptId };
  if (subjectOf(note.source) === "arabic") {
    await ArabicAttempt.updateOne(attempt, {
      $set: { teacherDecision, teacherDecidedAt: decidedAt },
    });
    return;
  }
  if (!note.attemptId || !teacherDecision) return;
  const teacherFindings = errors.map((e) => ({ ...e, category: categoryOf(e.code) }));
  await QuranAttempt.updateOne(attempt, {
    $set: { teacherDecision, teacherDecidedAt: decidedAt, teacherFindings },
  });
  await refreshLearnerProfile(childId);
}

/** The teacher decides and closes the note, once, with a text or a voice for the parent or nothing. */
export async function decideNote(req, res) {
  const { note, child, shown } = await findMyNote(req);
  const errors = (req.body.errors ?? []).map(({ wordIndex, code }) => ({
    wordIndex: Number(wordIndex),
    code: String(code),
  }));
  const problem = problemOf(req, note, errors);
  if (problem) return invalidInput(res, [{ path: [problem.field], message: problem.message }]);
  if (note.status !== "open") throw new AppError(409, "This note is already closed");

  const changes = {
    decision: String(req.body.decision),
    // One per word and code
    errors: [...new Map(errors.map((e) => [`${e.wordIndex}:${e.code}`, e])).values()],
    comment: req.body.comment ? String(req.body.comment) : null,
    decidedBy: req.user._id,
    decidedAt: new Date(),
  };
  const voice = req.file ? await keepVoice(req.file) : undefined;
  const closed = await closeNote(note, changes, voice);
  if (!closed) throw new AppError(409, "This note is already closed");
  // Consent may have been withdrawn, or the child archived, while the voice was being saved
  if (voice && !(await Child.exists({ _id: child._id, status: "active" }))) {
    await discardVoice(TeacherNote, closed._id);
  }

  await decideAttempt(note, child._id, changes);
  await recordAudit({
    actor: req.user,
    action: "note.decided",
    target: { type: "Child", id: child._id },
    meta: { reason: `${note.source} ${changes.decision}` },
  });
  res.status(200).json({ status: "success", note: show(closed, shown) });
}
