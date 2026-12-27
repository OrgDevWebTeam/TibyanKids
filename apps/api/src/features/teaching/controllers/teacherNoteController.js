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
import { auditRefusal, teacherView } from "../services/assignedChild.js";
import { reviewAccess, reviewScope, reviewTeachers } from "../services/reviewTeacher.js";
import { readingText } from "../../arabic/services/arabicItems.js";
import { decisionsFor, subjectOf } from "../services/noteRules.js";
import {
  PLAYABLE_VOICE,
  VOICE_FILE,
  sendVoice,
  voiceView,
} from "../../../shared/storage/voiceFiles.js";
import { listNotesQuery } from "../validation/teacherValidation.js";

const PAGE_SIZE = 50;

const EARLIER_ATTEMPTS = 5;

/** `child` is null for a shared note: the teacher is not told whose recitation it is. */
export const show = (note, child) => ({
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
export async function findMyNote(req) {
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
