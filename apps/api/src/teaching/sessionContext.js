// What the teacher's session page shows besides the booking (Reserved sessions · Session details):
// the session's subject, and the child's biggest gap in the Quran, for "Teacher sets title". The
// gap is worked out from the mistake counts the learner profile keeps (surah, ayah, how many
// times): no recording or sound of the child is read or kept here.
import LearnerProfile from "../Models/LearnerProfile.js";
import TeacherProfile from "../Models/TeacherProfile.js";
import { surahName } from "../quran/quranProgress.js";

/**
 * The subject of the teacher's one-to-one sessions: the one they teach when they teach only one.
 * A booking has no subject of its own, so a teacher of both gets null.
 */
export async function sessionSubject(teacherId) {
  const profile = await TeacherProfile.findOne({ teacherId }).select("subjects").lean();
  const subjects = profile?.subjects ?? [];
  return subjects.length === 1 ? subjects[0] : null;
}

/** The mistake each child repeated most (the newest of a tie), as a Map by the child's id. */
export async function biggestGaps(childIds) {
  const profiles = await LearnerProfile.find({ childId: { $in: childIds } })
    .select("childId repeatedErrors")
    .lean();
  const gaps = new Map();
  for (const profile of profiles) {
    const [top] = [...(profile.repeatedErrors ?? [])].sort(
      (a, b) => b.count - a.count || b.lastAt - a.lastAt,
    );
    if (top) {
      gaps.set(String(profile.childId), {
        surah: top.surah,
        name: surahName(top.surah),
        ayah: top.ayah,
        count: top.count,
      });
    }
  }
  return gaps;
}
