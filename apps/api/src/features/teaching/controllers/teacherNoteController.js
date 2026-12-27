// A teacher reads the notes of their children's Quran sessions and Arabic reading, decides and closes them (BE-10).
// Only notes of the children they review now, and the shared ones of children without a teacher
// (src/features/teaching/services/reviewTeacher.js, security gate 2).
import mongoose from "mongoose";
import AppError from "../../../shared/AppError.js";
import AudioRecording from "../../quran/models/AudioRecording.js";
import config from "../../../shared/settings/env.js";
import { audioTokens } from "../../../shared/storage/childRecordings.js";
import ArabicAttempt from "../../arabic/models/ArabicAttempt.js";
import QuranAttempt from "../../quran/models/QuranAttempt.js";
import TeacherNote from "../models/TeacherNote.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { auditRefusal, teacherView } from "../services/assignedChild.js";
import { reviewAccess, reviewScope, reviewTeachers } from "../services/reviewTeacher.js";
import { refreshLearnerProfile } from "../../progress/services/learnerProfile.js";
import { readingText } from "../../arabic/services/arabicItems.js";
import { attemptDecisionFor, categoryOf, decisionsFor, subjectOf } from "../services/noteRules.js";
import { discardVoice } from "../../../shared/storage/recordingRemoval.js";
import {
  PLAYABLE_VOICE,
  VOICE_FILE,
  dropVoiceFile,
  keepVoice,
  sendVoice,
  voiceView,
} from "../../../shared/storage/voiceFiles.js";
import Child from "../../children/models/Child.js";
import { listNotesQuery } from "../validation/teacherValidation.js";

const PAGE_SIZE = 50;
const EARLIER_ATTEMPTS = 5;

/** `child` is null for a shared note: the teacher is not told whose recitation it is. */
const show = (note, child) => ({
  id: note._id,
  childId: child ? note.childId : null,
  child: child ? teacherView(child) : null,
  sessionId: note.sessionId,
  source: note.source,
  subject: subjectOf(note.source),
  surah: note.surah ?? null,
  ayah: note.ayah ?? null,
  // Arabic: the word or the sentence the child read
  reading: note.itemCode
    ? { stage: note.stage, text: readingText(note.stage, note.itemCode) }
    : null,
  attemptId: note.attemptId,
  aiDecision: note.aiDecision,
  status: note.status,
  decision: note.decision,
  errors: (note.errors ?? []).map(({ wordIndex, code }) => ({ wordIndex, code })),
  comment: note.comment ?? null,
  voice: voiceView(note.voice),
  // What the teacher may answer for this note
  decisions: decisionsFor(note.source),
  decidedAt: note.decidedAt,
  createdAt: note.createdAt,
});

/** The note in the URL if this teacher may review it or read it now, or 404. */
async function findMyNote(req) {
  if (!mongoose.isValidObjectId(req.params.noteId)) throw new AppError(404, "Note not found");
  const note = await TeacherNote.findOne({ _id: { $eq: String(req.params.noteId) } });
  const found = note && (await reviewAccess(req.user._id, note));
  if (!found) {
    // Not a refusal when another teacher was first with a shared one
    const childId = note && String(note.childId);
    const reviewed =
      childId && (await reviewTeachers([childId], subjectOf(note.source))).has(childId);
    if (reviewed) await auditRefusal(req, childId);
    throw new AppError(404, "Note not found");
  }
  return { note, child: found.child, shown: found.shared ? null : found.child };
}

export async function listMyNotes(req, res) {
  const query = listNotesQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);

  const scope = await reviewScope(req.user._id);
  // Only the teacher's students, when the query names a child
  const named = query.data.childId
    ? { childId: { $in: [scope.students.get(query.data.childId)?._id].filter(Boolean) } }
    : {};
  const filter = { ...(query.data.status === "closed" ? scope.closed : scope.open), ...named };
  if (query.data.source) filter.source = { $in: query.data.source.map(String) };

  const [notes, open] = await Promise.all([
    TeacherNote.find(filter).sort({ createdAt: 1, _id: 1 }).limit(PAGE_SIZE).lean(),
    TeacherNote.aggregate([
      { $match: { ...scope.open, ...named } },
      { $group: { _id: "$source", count: { $sum: 1 } } },
    ]),
  ]);

  res.status(200).json({
    status: "success",
    // The open notes of each kind, for the queue's tabs
    open: Object.fromEntries(open.map(({ _id, count }) => [_id, count])),
    notes: notes.map((note) => show(note, scope.students.get(String(note.childId)))),
  });
}

/** The child's last readings of the same word or sentence before this one, newest first. */
async function earlierReadings({ childId, stage, itemCode, createdAt }) {
  const before = await ArabicAttempt.find({
    childId,
    stage,
    itemCode: { $eq: itemCode },
    createdAt: { $lt: createdAt },
  })
    .sort({ createdAt: -1 })
    .limit(EARLIER_ATTEMPTS)
    .select("result.decision aiFailure teacherDecision createdAt")
    .lean();
  return before.map((tried) => ({
    at: tried.createdAt,
    decision: tried.teacherDecision ?? tried.result?.decision ?? null,
    decidedBy: tried.teacherDecision != null ? "teacher" : tried.aiFailure ? null : "ai",
    findings: [],
  }));
}

/** The child's last tries of the same ayah before this one, newest first: decisions and codes only. */
async function earlierAttempts(attempt) {
  const before = await QuranAttempt.find({
    familyId: attempt.familyId,
    childId: attempt.childId,
    surah: attempt.surah,
    ayah: attempt.ayah,
    createdAt: { $lt: attempt.createdAt },
  })
    .sort({ createdAt: -1 })
    .limit(EARLIER_ATTEMPTS)
    .select("result.decision result.findings aiFailure teacherDecision teacherFindings createdAt")
    .lean();
  return before.map((tried) => {
    // A teacher's decision always wins over the model's, with its own mistakes
    const byTeacher = tried.teacherDecision != null;
    const findings = byTeacher ? tried.teacherFindings : tried.result?.findings;
    return {
      at: tried.createdAt,
      decision: tried.teacherDecision ?? tried.result?.decision ?? null,
      decidedBy: byTeacher ? "teacher" : tried.aiFailure ? null : "ai",
      findings: (findings ?? []).map(({ wordIndex, category, code }) => ({
        wordIndex,
        category,
        code,
      })),
    };
  });
}

/**
 * One note, with what the model found in the attempt and how sure it was (codes and numbers only),
 * and the child's earlier tries of the same ayah.
 */
export async function getMyNote(req, res) {
  const { note, shown } = await findMyNote(req);
  if (subjectOf(note.source) === "arabic") {
    const read = await ArabicAttempt.findById(note.attemptId).lean();
    return res.status(200).json({
      status: "success",
      note: {
        ...show(note, shown),
        level: null,
        aiChecked: read ? !read.aiFailure : null,
        findings: [],
        earlierAttempts: read ? await earlierReadings(read) : [],
      },
    });
  }
  const attempt =
    note.attemptId &&
    (await QuranAttempt.findById(note.attemptId)
      .select("familyId childId surah ayah createdAt result.findings level aiFailure")
      .lean());
  res.status(200).json({
    status: "success",
    note: {
      ...show(note, shown),
      level: attempt?.level ?? null,
      // false: the AI service failed, so nothing was checked and there are no findings
      aiChecked: attempt ? !attempt.aiFailure : null,
      findings: (attempt?.result?.findings ?? []).map(
        ({ wordIndex, category, code, confidence }) => ({ wordIndex, category, code, confidence }),
      ),
      earlierAttempts: attempt ? await earlierAttempts(attempt) : [],
    },
  });
}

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

/**
 * A short-lived link to listen to the recording of a note's attempt (FR-QUR-006). Only when
 * TEACHER_RECORDING_ACCESS is on and recordings are kept. Playing it is audited.
 */
export async function noteRecordingLink(req, res) {
  const notFound = () => new AppError(404, "Recording not found");
  if (!config.teacherRecordingAccess || !audioTokens) throw notFound();

  const { note } = await findMyNote(req);
  if (!note.attemptId) throw notFound();
  const recording = await AudioRecording.findOne({
    attemptId: note.attemptId,
    childId: note.childId,
    expiresAt: { $gt: new Date() },
  });
  if (!recording) throw notFound();

  const token = audioTokens.create({ recordingId: recording._id, userId: req.user._id });
  res.status(201).json({ status: "success", token, expiresInSeconds: config.audioLinkSeconds });
}

/** The voice the teacher left with their decision, to hear it again. */
export async function playNoteVoice(req, res) {
  const { note } = await findMyNote(req);
  await sendVoice(
    res,
    await TeacherNote.findOne({ _id: note._id, ...PLAYABLE_VOICE() }).select(VOICE_FILE),
  );
}
