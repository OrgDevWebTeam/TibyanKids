// A child's Quran lessons for the assigned teacher: the last ones, and "Repeat lesson", which gives
// the child the last finished lesson again the next time they come, even on the same day. Without
// it, a finished lesson is never done again (src/quran/quranLessons.js).
import QuranLesson from "../Models/QuranLesson.js";
import AppError from "../utils/AppError.js";
import { recordAudit } from "../utils/audit.js";
import { findAssignedChild } from "../teaching/assignedChild.js";
import { requireReason } from "../teaching/progressAccess.js";
import { showLesson } from "../quran/childLesson.js";
import { recitationLevelFor } from "../quran/quranPlan.js";

async function assignedChild(req) {
  const found = await findAssignedChild(req, req.params.childId);
  if (!found) throw new AppError(404, "Child not found");
  return found.child;
}

/** GET /teacher/children/:childId/quran-lessons: the last 10 lessons, the newest first. */
export async function listLessons(req, res) {
  const child = await assignedChild(req);
  await requireReason(req, child._id);
  const lessons = await QuranLesson.find({ childId: child._id })
    .sort({ createdAt: -1, _id: -1 })
    .limit(10)
    .lean();
  res.status(200).json({ status: "success", lessons: lessons.map(showLesson) });
}

/**
 * POST /teacher/children/:childId/quran-lessons/repeat: the child's last finished lesson of their
 * level again. 409 when a lesson is open or already waiting, or none was finished yet.
 */
export async function repeatLesson(req, res) {
  const child = await assignedChild(req);
  const level = recitationLevelFor(child.quranLevel);
  const mine = { childId: child._id, level };
  if (await QuranLesson.exists({ ...mine, status: { $in: ["open", "waiting"] } })) {
    throw new AppError(409, "The child has a lesson to finish first", "lesson_open");
  }
  const last = await QuranLesson.findOne({ ...mine, status: "done" })
    .sort({ createdAt: -1, _id: -1 })
    .lean();
  if (!last) throw new AppError(409, "The child has not finished a lesson yet", "no_lesson");

  let lesson;
  try {
    lesson = await QuranLesson.create({
      familyId: child.familyId,
      ...mine,
      surah: last.surah,
      fromAyah: last.fromAyah,
      toAyah: last.toAyah,
      status: "waiting",
      repeatOf: last.repeatOf ?? last._id,
      requestedBy: req.user._id,
    });
  } catch (error) {
    // Asked at the same moment by another request: that one is waiting
    if (error.code === 11000) throw new AppError(409, "A lesson is already waiting", "lesson_open");
    throw error;
  }
  await recordAudit({
    actor: req.user,
    action: "quran_lesson.repeat_requested",
    target: { type: "Child", id: child._id },
    meta: { reason: `surah ${last.surah}, ayat ${last.fromAyah}-${last.toAyah}` },
  });
  res.status(201).json({ status: "success", lesson: showLesson(lesson) });
}
