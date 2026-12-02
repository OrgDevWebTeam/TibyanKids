// A teacher reads the notes of their children's Quran sessions, decides and closes them (BE-10).
// Only notes of children the teacher is assigned to now (security gate 2).
import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import QuranAttempt from "../Models/QuranAttempt.js";
import TeacherAssignment from "../Models/TeacherAssignment.js";
import TeacherNote from "../Models/TeacherNote.js";
import { invalidInput } from "../middlewares/validate.js";
import { recordAudit } from "../utils/audit.js";
import { findAssignedChild, reachableChildren, teacherView } from "../teaching/assignedChild.js";
import { refreshLearnerProfile } from "../learner/learnerProfile.js";
import { attemptDecisionFor, decisionsFor } from "../notes/noteRules.js";
import { listNotesQuery } from "../validations/teacherValidation.js";

const PAGE_SIZE = 50;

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
  const notes = await TeacherNote.find({
    childId: { $in: [...children.values()].map((child) => child._id) },
    status: { $eq: query.data.status },
  })
    .sort({ createdAt: 1, _id: 1 })
    .limit(PAGE_SIZE)
    .lean();

  res.status(200).json({
    status: "success",
    notes: notes.map((note) => ({
      ...show(note),
      child: teacherView(children.get(String(note.childId))),
    })),
  });
}

/** One note, with the model's findings for the attempt (codes only). */
export async function getMyNote(req, res) {
  const { note, child } = await findMyNote(req);
  const attempt =
    note.attemptId &&
    (await QuranAttempt.findById(note.attemptId).select("result.findings level").lean());
  res.status(200).json({
    status: "success",
    note: {
      ...show(note),
      child: teacherView(child),
      level: attempt?.level ?? null,
      findings: (attempt?.result?.findings ?? []).map(({ wordIndex, category, code }) => ({
        wordIndex,
        category,
        code,
      })),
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

  const now = new Date();
  const closed = await TeacherNote.findOneAndUpdate(
    { _id: note._id, status: "open" },
    { $set: { status: "closed", decision, decidedBy: req.user._id, decidedAt: now } },
    { returnDocument: "after" },
  );
  if (!closed) throw new AppError(409, "This note is already closed");

  const attemptDecision = attemptDecisionFor(decision);
  if (note.attemptId && attemptDecision) {
    await QuranAttempt.updateOne(
      { _id: note.attemptId },
      { $set: { teacherDecision: attemptDecision, teacherDecidedAt: now } },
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
