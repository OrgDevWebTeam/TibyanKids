// The parent's "Quran progress" tab (SCR-P05, docs/contracts/quran-progress.md). The rules are in
// src/features/quran/services/quranProgress.js; this file only reads.
import AppError from "../../../shared/AppError.js";
import AudioRecording from "../models/AudioRecording.js";
import QuranAttempt from "../models/QuranAttempt.js";
import QuranSession from "../models/QuranSession.js";
import TeacherNote from "../../teaching/models/TeacherNote.js";
import User from "../../accounts/models/User.js";
import { keepsRecordings } from "../../../shared/storage/childRecordings.js";
import { activeChild, findMyChild } from "../../../shared/security/findMyChild.js";
import { reviewTeachers } from "../../teaching/services/reviewTeacher.js";
import { progressView } from "../services/quranProgress.js";
import { ARABIC_SOURCES, QURAN_WAITING_SOURCES } from "../../teaching/services/noteRules.js";

const MAX_REVIEWS = 20;

/** GET /children/:id/quran-progress */
export async function getQuranProgress(req, res) {
  const qr = req.user.role === "child";
  const child = qr ? await activeChild(req) : await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  const mine = { childId: child._id };

  const [attempts, session, waitingNotes, reviews, recordings] = await Promise.all([
    // A recording the teacher could not judge is not the child's attempt (SCR-T02)
    QuranAttempt.find({ ...mine, teacherDecision: { $ne: "poor_audio" } })
      .select("surah ayah result.decision teacherDecision aiFailure createdAt")
      .lean(),
    QuranSession.findOne(mine)
      .sort({ createdAt: -1, _id: -1 })
      .select("surah status currentAyah endedAt deadlineAt tries unclearTries.ayah")
      .lean(),
    // Only what the checker was not sure about, or the child moved on from after the last wrong
    // try. The quality sample is our own check, not a doubt about the child, so a parent does not
    // wait for it.
    TeacherNote.find({ ...mine, status: "open", source: { $in: QURAN_WAITING_SOURCES } })
      .select("surah ayah attemptId createdAt")
      .lean(),
    // Teacher review comments are addressed to the parent.
    qr
      ? []
      : TeacherNote.find({
          ...mine,
          status: "closed",
          attemptId: { $ne: null },
          source: { $nin: ARABIC_SOURCES },
        })
          .sort({ decidedAt: -1, _id: -1 })
          .limit(MAX_REVIEWS)
          .select("surah ayah attemptId decision errors comment voice decidedBy decidedAt")
          .lean(),
    // Only the parent can listen
    qr || !keepsRecordings
      ? []
      : AudioRecording.distinct("attemptId", { ...mine, expiresAt: { $gt: new Date() } }),
  ]);
  const recorded = new Set(recordings.map(String));
  // The parent sees what waits only while there is a recording to hear. The teacher still has the rest.
  const shown = qr
    ? waitingNotes
    : waitingNotes.filter((note) => recorded.has(String(note.attemptId)));
  const reviewerId = qr
    ? undefined
    : (await reviewTeachers([child._id], "quran")).get(String(child._id));
  // The name only: never a teacher's email
  const teachers = await User.find({
    _id: { $in: [...reviews.map((note) => note.decidedBy), ...(reviewerId ? [reviewerId] : [])] },
  })
    .select("name")
    .lean();

  const reviewer = teachers.find((teacher) => String(teacher._id) === reviewerId);

  res.status(200).json({
    status: "success",
    progress: progressView({
      attempts,
      session,
      waitingNotes: shown,
      reviews,
      teachers,
      recorded,
      marks: child.memorizedSurahs ?? [],
      reviewer: reviewer ? { id: reviewer._id, name: reviewer.name ?? null } : null,
    }),
  });
}
