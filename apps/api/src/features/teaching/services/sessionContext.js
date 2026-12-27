// The child's biggest gap in the Quran, for the session's page. From mistake counts: no recording is read.
import LearnerProfile from "../../progress/models/LearnerProfile.js";
import { surahName } from "../../quran/services/quranProgress.js";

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
