// The surahs a child knows by heart (docs/contracts/teacher-students.md): only a teacher of the Quran
// who has the child as a student says so, on the child's page in My students. The parent reads them
// in Quran progress.
import Child from "../../children/models/Child.js";
import QuranAttempt from "../models/QuranAttempt.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { arrange, orderOf } from "../../content/services/planetOrder.js";
import { surahName, surahsView } from "../services/quranProgress.js";
import { findAssignedChild } from "../../teaching/services/assignedChild.js";
import { requireReason } from "../../teaching/services/progressAccess.js";
import { teachersOf } from "../../teaching/services/reviewTeacher.js";

/** The child in the URL, if they are this teacher's student and the teacher gives the Quran. */
async function myQuranStudent(req) {
  const found = await findAssignedChild(req, req.params.childId);
  if (!found) throw new AppError(404, "Child not found");
  if ((await teachersOf("quran", [req.user._id])).length === 0) {
    throw new AppError(403, "Only a teacher of the Quran can do this", "not_quran_teacher");
  }
  return found.child;
}

/**
 * GET /teacher/children/:childId/memorized-surahs: the surahs of the Quran planet, as the content
 * admin has them on Planets Content and in that order, and how the child does in each.
 */
export async function listMemorizedSurahs(req, res) {
  const child = await myQuranStudent(req);
  await requireReason(req, child._id);
  const attempts = await QuranAttempt.find({
    childId: child._id,
    teacherDecision: { $ne: "poor_audio" },
  })
    .select("surah ayah result.decision teacherDecision aiFailure createdAt")
    .lean();
  const marked = new Set((child.memorizedSurahs ?? []).map(({ surah }) => surah));
  const surahs = arrange(surahsView(attempts, []), await orderOf("quran"), ({ surah }) => surah);
  res.status(200).json({
    status: "success",
    // What the child recited right, without the teacher's marks: it helps the teacher decide
    surahs: surahs.map(({ surah, name, ayat, ayatMemorized }) => ({
      surah,
      name,
      ayat,
      ayatRight: ayatMemorized,
      memorized: marked.has(surah),
    })),
  });
}

/** PUT /teacher/children/:childId/memorized-surahs/:surah { memorized }: marks it, or takes it back. */
export async function saveMemorizedSurah(req, res) {
  const surah = Number(req.params.surah);
  const memorized = req.body.memorized === true;
  const child = await myQuranStudent(req);
  if (!surahName(surah)) throw new AppError(404, "Surah not found");

  await inTransaction(async (session) => {
    const { modifiedCount } = await Child.updateOne(
      {
        _id: child._id,
        status: "active",
        "memorizedSurahs.surah": memorized ? { $ne: surah } : surah,
      },
      memorized
        ? { $push: { memorizedSurahs: { surah, markedBy: req.user._id, markedAt: new Date() } } }
        : { $pull: { memorizedSurahs: { surah } } },
      { session, runValidators: true },
    );
    // Already so: nothing changed, and nothing to write down
    if (modifiedCount === 0) return;
    await recordAudit({
      actor: req.user,
      action: "child.surah_memorized",
      target: { type: "Child", id: child._id },
      meta: { field: "memorizedSurahs", reason: `surah ${surah}: ${memorized ? "yes" : "no"}` },
      session,
    });
  });
  res.status(200).json({ status: "success", surah, memorized });
}
