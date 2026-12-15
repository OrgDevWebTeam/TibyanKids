// A teacher reads the notes of their children's Quran sessions, decides and closes them (BE-10).
// Only notes of children the teacher is assigned to now (security gate 2).
import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import AudioRecording from "../Models/AudioRecording.js";
import config from "../config/env.js";
import { audioTokens } from "../utils/childRecordings.js";
import QuranAttempt from "../Models/QuranAttempt.js";
import TeacherAssignment from "../Models/TeacherAssignment.js";
import TeacherNote from "../Models/TeacherNote.js";
import { invalidInput } from "../middlewares/validate.js";
import { recordAudit } from "../utils/audit.js";
import { findAssignedChild, reachableChildren, teacherView } from "../teaching/assignedChild.js";
import { refreshLearnerProfile } from "../learner/learnerProfile.js";
import { attemptDecisionFor, categoryOf, decisionsFor } from "../notes/noteRules.js";
import { listNotesQuery } from "../validations/teacherValidation.js";

const PAGE_SIZE = 50;
const EARLIER_ATTEMPTS = 5;

const show = (note) => ({
  id: note._id,
  childId: note.childId,
  sessionId: note.sessionId,
  source: note.source,
  surah: note.surah,
  ayah: note.ayah,
  attemptId: note.attemptId,
  aiDecision: note.aiDecision,
  status: note.status,
  decision: note.decision,
  errors: (note.errors ?? []).map(({ wordIndex, code }) => ({ wordIndex, code })),
  comment: note.comment ?? null,
  // What the teacher may answer for this note
  decisions: decisionsFor(note.source),
  decidedAt: note.decidedAt,
  createdAt: note.createdAt,
});

/** The note in the URL if it is about a child this teacher may see now, or 404. */
async function findMyNote(req) {
  if (!mongoose.isValidObjectId(req.params.noteId)) throw new AppError(404, "Note not found");
  const note = await TeacherNote.findOne({ _id: { $eq: String(req.params.noteId) } });
  const found = note && (await findAssignedChild(req, note.childId));
  if (!found) throw new AppError(404, "Note not found");
  return { note, child: found.child };
}

export async function listMyNotes(req, res) {
  const query = listNotesQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);

  const assignments = await TeacherAssignment.find({ teacherId: req.user._id, status: "active" })
    .select("childId")
    .lean();
  const children = new Map(
    (await reachableChildren(assignments)).map((child) => [String(child._id), child]),
  );
  // Only the teacher's children, also when the query names another child
  let ids = [...children.values()].map((child) => child._id);
  if (query.data.childId) ids = ids.filter((id) => String(id) === query.data.childId);
  const filter = { childId: { $in: ids }, status: { $eq: String(query.data.status) } };
  if (query.data.source) filter.source = { $in: query.data.source.map(String) };

  const [notes, open] = await Promise.all([
    TeacherNote.find(filter).sort({ createdAt: 1, _id: 1 }).limit(PAGE_SIZE).lean(),
    TeacherNote.aggregate([
      { $match: { childId: { $in: ids }, status: "open" } },
      { $group: { _id: "$source", count: { $sum: 1 } } },
    ]),
  ]);

  res.status(200).json({
    status: "success",
    // The open notes of each kind, for the queue's tabs
    open: Object.fromEntries(open.map(({ _id, count }) => [_id, count])),
    notes: notes.map((note) => ({
      ...show(note),
      child: teacherView(children.get(String(note.childId))),
    })),
  });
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
  const { note, child } = await findMyNote(req);
  const attempt =
    note.attemptId &&
    (await QuranAttempt.findById(note.attemptId)
      .select("familyId childId surah ayah createdAt result.findings level aiFailure")
      .lean());
  res.status(200).json({
    status: "success",
    note: {
      ...show(note),
      child: teacherView(child),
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
 * on the attempt, and the learner profile follows (Architecture §7.2).
 */
export async function decideNote(req, res) {
  const { note, child } = await findMyNote(req);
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
  const unique = [...new Map(errors.map((e) => [`${e.wordIndex}:${e.code}`, e])).values()];

  const comment = req.body.comment ? String(req.body.comment) : null;
  // The parent sees the reviews of recitations only, so nobody would read it
  if (comment && !note.attemptId) {
    return invalidInput(res, [
      { path: ["comment"], message: "Only for the review of a recitation" },
    ]);
  }

  const now = new Date();
  const closed = await TeacherNote.findOneAndUpdate(
    { _id: note._id, status: "open" },
    {
      $set: {
        status: "closed",
        decision,
        errors: unique,
        comment,
        decidedBy: req.user._id,
        decidedAt: now,
      },
    },
    { returnDocument: "after" },
  );
  if (!closed) throw new AppError(409, "This note is already closed");

  const attemptDecision = attemptDecisionFor(decision);
  if (note.attemptId && attemptDecision) {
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

  res.status(200).json({ status: "success", note: show(closed) });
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
