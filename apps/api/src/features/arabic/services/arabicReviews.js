// An Arabic reading a teacher checks (docs/contracts/teacher-reviews.md): a word or a sentence the
// child read TRIES times without a right reading. Only the recording of the last try is kept, and
// only while teachers can listen: there is nothing to review without it.
import ArabicAttempt from "../models/ArabicAttempt.js";
import TeacherNote from "../../teaching/models/TeacherNote.js";
import config from "../../../shared/settings/env.js";
import { limitsOfFamily } from "../../billing/services/planLimits.js";
import { tellReadingToReview } from "../../teaching/services/teacherNotices.js";
import { keepRecording } from "../../../shared/storage/childRecordings.js";
import { TRIES } from "./arabicDay.js";
import { readingText } from "./arabicItems.js";

/**
 * After a try was saved: sends it to the teacher when it was the last one and none was right. It
 * never throws: the child still gets the result.
 */
export async function sendReadingToTeacher(attempt, tries, file) {
  if (!config.teacherRecordingAccess || tries !== TRIES || attempt.correct) return;
  const { _id, familyId, childId, stage, itemCode } = attempt;
  try {
    const same = { childId, stage, itemCode: { $eq: itemCode } };
    if (await ArabicAttempt.exists({ ...same, correct: true })) return;
    if (!(await limitsOfFamily(familyId)).teacherReview) return;
    // A recording with no note is deleted by the hourly cleanup (recordingRemoval.js)
    if (!(await keepRecording(attempt, file))) return;
    const note = await TeacherNote.create({
      familyId,
      childId,
      // A reading is not part of a session: it stands for itself
      sessionId: _id,
      source: attempt.result.decision === "uncertain" ? "unsure_reading" : "reading_limit",
      stage,
      itemCode,
      attemptId: _id,
      aiDecision: attempt.result.decision,
    });
    await tellReadingToReview({ ...note.toObject(), text: readingText(stage, itemCode) });
  } catch (error) {
    console.error(`Review of Arabic attempt ${_id} failed: ${error.code ?? error.name}`);
  }
}
