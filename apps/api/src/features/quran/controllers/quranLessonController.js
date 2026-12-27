// A child's Quran lessons for the assigned teacher: the last ones (src/features/quran/services/quranLessons.js).
import QuranLesson from "../models/QuranLesson.js";
import AppError from "../../../shared/AppError.js";
import { findAssignedChild } from "../../teaching/services/assignedChild.js";
import { requireReason } from "../../teaching/services/progressAccess.js";
import { showLesson } from "../services/childLesson.js";

/** The teacher's own student, or 404. */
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
