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

/**
 * The teacher decides and closes the note, once. For an ayah, the decision replaces the model's
 * on the attempt, and the learner profile follows (Architecture §7.2). What they tell the parent is
 * text, a voice (multipart, the sound in "audio"), both or nothing.
 */
export async function decideNote(req, res) {
  const { note, child, shown } = await findMyNote(req);
  const decision = String(req.body.decision);
  if (!decisionsFor(note.source).includes(decision)) {
    return invalidInput(res, [
      { path: ["decision"], message: `Must be one of: ${decisionsFor(note.source).join(", ")}` },
    ]);
  }
  // Mistakes are named only for "needs_practice"; one per word and code
  const errors = (req.body.errors ?? []).map(({ wordIndex, code }) => ({
    wordIndex: Number(wordIndex),
    code: String(code),
  }));
  if (errors.length > 0 && decision !== "needs_practice") {
    return invalidInput(res, [{ path: ["errors"], message: "Only with needs_practice" }]);
  }
  const arabic = subjectOf(note.source) === "arabic";
  // The codes are the recitation's
  if (errors.length > 0 && arabic) {
    return invalidInput(res, [{ path: ["errors"], message: "Only for a recitation" }]);
  }
  const unique = [...new Map(errors.map((e) => [`${e.wordIndex}:${e.code}`, e])).values()];

  const comment = req.body.comment ? String(req.body.comment) : null;
  // The parent sees the reviews of recitations only, so nobody would read it
  if (comment && !note.attemptId) {
    return invalidInput(res, [
      { path: ["comment"], message: "Only for the review of a recitation" },
    ]);
  }

  if (req.file && !note.attemptId) {
    return invalidInput(res, [{ path: ["audio"], message: "Only for the review of a recitation" }]);
  }
  if (note.status !== "open") throw new AppError(409, "This note is already closed");

  const voice = req.file ? await keepVoice(req.file) : undefined;
  const now = new Date();
  let closed;
  try {
    closed = await TeacherNote.findOneAndUpdate(
      { _id: note._id, status: "open" },
      {
        $set: {
          status: "closed",
          decision,
          errors: unique,
          comment,
          ...(voice && { voice }),
          decidedBy: req.user._id,
          decidedAt: now,
        },
      },
      { returnDocument: "after" },
    );
  } catch (error) {
    if (voice) await dropVoiceFile(voice);
    throw error;
  }
  if (!closed) {
    // Another teacher, or another tab, was first
    if (voice) await dropVoiceFile(voice);
    throw new AppError(409, "This note is already closed");
  }
  // Consent may have been withdrawn, or the child archived, while the voice was being saved
  if (voice && !(await Child.exists({ _id: child._id, status: "active" }))) {
    await discardVoice(TeacherNote, closed._id);
  }

  const attemptDecision = attemptDecisionFor(decision);
  if (arabic) {
    await ArabicAttempt.updateOne(
      { _id: note.attemptId },
      { $set: { teacherDecision: attemptDecision, teacherDecidedAt: now } },
    );
  } else if (note.attemptId && attemptDecision) {
    await QuranAttempt.updateOne(
      { _id: note.attemptId },
      {
        $set: {
          teacherDecision: attemptDecision,
          teacherDecidedAt: now,
          teacherFindings: unique.map((e) => ({ ...e, category: categoryOf(e.code) })),
        },
      },
    );
    await refreshLearnerProfile(child._id);
  }
  await recordAudit({
    actor: req.user,
    action: "note.decided",
    target: { type: "Child", id: child._id },
    meta: { reason: `${note.source} ${decision}` },
  });

  res.status(200).json({ status: "success", note: show(closed, shown) });
}
