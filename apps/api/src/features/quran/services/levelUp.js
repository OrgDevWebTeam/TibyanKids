// When a child may move up a level (BE-16). The placement test sets the first level; then the
// child must finish the level's plan, and a teacher confirms the move: the AI never promotes.
//
// Quran: the plan is the content admin's plan of the child's checker level (src/features/quran/services/quranPlan.js;
// without one, the prototype's 25 ayat), each ayah accepted at the child's checker level (the
// teacher's decision overrides the AI's) or passed to the teacher after its tries (unless the
// teacher then marked it wrong or unclear), since the last confirmed level-up. The move is to
// the next checker level: beginner (0-1) to intermediate (2), intermediate (2-3) to advanced (4);
// there is none after advanced.
import QuranSession from "../models/QuranSession.js";
import QuranAttempt from "../models/QuranAttempt.js";
import { tracksOf } from "../../progress/services/tracks.js";
import { planOf } from "./childPlan.js";
import { planAyat, recitationLevelFor } from "./quranPlan.js";
import { teacherAyat } from "./sessionRules.js";

/** The first level of the next checker level, or null after advanced. */
export function nextQuranLevel(level) {
  if (level <= 1) return 2;
  if (level <= 3) return 4;
  return null;
}

const ayahKey = ({ surah, ayah }) => `${surah}:${ayah}`;

/**
 * The plan's ayat the child has not finished yet at their checker level since the last confirmed
 * level-up. Finished: accepted (the teacher's decision overrides the AI's), or passed to the teacher after
 * the tries and not marked wrong or unclear.
 */
export async function ayatLeft(child, ayat, dbSession = null) {
  const currentLevel = child.quranLevel ?? null;
  const since = child.quranLevelConfirmedAt ? { $gt: child.quranLevelConfirmedAt } : null;
  const attempts = await QuranAttempt.find({
    childId: child._id,
    familyId: child.familyId,
    level: recitationLevelFor(currentLevel),
    ...(since ? { createdAt: since } : {}),
  })
    .select("surah ayah result.decision teacherDecision")
    .session(dbSession)
    .lean();

  const finished = new Set(
    attempts
      .filter((attempt) => (attempt.teacherDecision ?? attempt.result?.decision) === "accepted")
      .map(ayahKey),
  );

  // The ayat the child moved on from, which went to the teacher, in sessions at this level only
  const byId = new Map(attempts.map((attempt) => [String(attempt._id), attempt]));
  const sessions = await QuranSession.find({
    childId: child._id,
    familyId: child.familyId,
    ...(since ? { startedAt: since } : {}),
  })
    .session(dbSession)
    .lean();
  for (const session of sessions) {
    const tries = session.tries ?? [];
    if (tries.some((t) => !byId.has(String(t.attemptId)))) continue;
    const { uncertain, retryLimit, unclearAudio } = teacherAyat(session);
    for (const ayah of [...uncertain, ...retryLimit, ...unclearAudio]) {
      const last = tries.findLast((t) => t.ayah === ayah);
      const verdict = last && byId.get(String(last.attemptId)).teacherDecision;
      if (!verdict || verdict === "accepted") finished.add(ayahKey({ surah: session.surah, ayah }));
    }
  }

  return ayat.filter((ayah) => !finished.has(ayahKey(ayah)));
}

/** How many of the plan's ayat the child finished. The child's level bar counts these too. */
export const finishedAyat = async (child, ayat, dbSession = null) =>
  ayat.length - (await ayatLeft(child, ayat, dbSession)).length;

export async function getLevelUpEligibility(child, dbSession = null) {
  const { quranLevel: currentLevel } = await tracksOf(child);

  const ayat = planAyat(await planOf(child, dbSession));
  const result = {
    track: "quran",
    currentLevel,
    nextLevel: currentLevel === null ? null : nextQuranLevel(currentLevel),
    finished: 0,
    required: ayat.length,
    eligible: false,
  };

  if (result.nextLevel === null) return result;

  result.finished = await finishedAyat(child, ayat, dbSession);
  result.eligible = result.finished === result.required;
  return result;
}
