import QuranSession from "../Models/QuranSession.js";
import QuranAttempt from "../Models/QuranAttempt.js";
import { ayatInSurah } from "./sessionRules.js";

export const REQUIRED_SUCCESSFUL_SESSIONS = 3;
export const MAX_QURAN_LEVEL = 5;
export function recitationLevelFor(level) {
  if (level <= 1) return "beginner";
  if (level <= 3) return "intermediate";
  return "advanced";
}

export async function getLevelUpEligibility(child, dbSession = null) {
  const currentLevel = child.quranLevel ?? null;

  const result = {
    currentLevel,
    nextLevel: currentLevel !== null && currentLevel < MAX_QURAN_LEVEL ? currentLevel + 1 : null,
    successfulSessions: 0,
    requiredSessions: REQUIRED_SUCCESSFUL_SESSIONS,
    eligible: false,
  };

  if (result.nextLevel === null) return result;

  const filter = {
    childId: child._id,
    familyId: child.familyId,
    status: "completed",
    resumedFrom: null,
  };

  if (child.quranLevelConfirmedAt) {
    filter.startedAt = {
      $gt: child.quranLevelConfirmedAt,
    };
  }

  const sessions = await QuranSession.find(filter).session(dbSession).lean();
  for (const session of sessions) {
    const attempts = await QuranAttempt.find({
      _id: {
        $in: session.tries.map((item) => item.attemptId),
      },
      childId: child._id,
      familyId: child.familyId,
      surah: session.surah,
      level: recitationLevelFor(currentLevel),
    })
      .session(dbSession)
      .lean();

    const byId = new Map(attempts.map((attempt) => [String(attempt._id), attempt]));

    const decisions = new Map();

    for (const item of session.tries) {
      const attempt = byId.get(String(item.attemptId));

      decisions.set(item.ayah, attempt?.teacherDecision ?? attempt?.result?.decision);
    }

    const totalAyat = ayatInSurah(session.surah);

    const successful =
      totalAyat > 0 &&
      Array.from({ length: totalAyat }, (_, index) => index + 1).every(
        (ayah) => decisions.get(ayah) === "accepted",
      );

    if (successful) {
      result.successfulSessions += 1;
    }
  }

  result.eligible = result.successfulSessions >= REQUIRED_SUCCESSFUL_SESSIONS;

  return result;
}
