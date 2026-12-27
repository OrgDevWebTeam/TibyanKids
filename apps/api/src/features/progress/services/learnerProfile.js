// The learner profile (BE-03): built from all of a child's Quran attempts each time one is saved.
// Building it again from the start (instead of adding to it) means a repeated or lost update can
// never make it wrong, and it can be rebuilt at any time.
import Child from "../../children/models/Child.js";
import LearnerProfile from "../models/LearnerProfile.js";
import QuranAttempt from "../../quran/models/QuranAttempt.js";

// A mistake counts as repeated from its second time
export const REPEATED_AFTER = 2;
// Kept small: the planner only needs the most frequent ones
export const MAX_REPEATED_ERRORS = 50;

// A teacher's decision wins over the model's (BE-10, Architecture §7.2)
export const decisionOf = (attempt) => attempt.teacherDecision ?? attempt.result.decision;

// The teacher's mistakes when they named any, otherwise the model's
const findingsOf = (attempt) =>
  attempt.teacherDecision && attempt.teacherFindings?.length
    ? attempt.teacherFindings
    : (attempt.result.findings ?? []);

// Only "error" results say the child made a mistake. An "uncertain" result (or a technical
// finding) is the checker not being sure, not the child being wrong.
const countsAsMistake = (attempt, finding) =>
  decisionOf(attempt) === "error" && finding.category !== "technical";

/**
 * The profile of one child from their attempts, oldest first. A pure function: the same attempts
 * always give the same profile.
 */
export function buildProfile(allAttempts, levels = {}) {
  const ayat = new Map();
  const mistakes = new Map();
  // A recording the teacher could not judge (poor_audio) is not the child's attempt (SCR-T02)
  const attempts = allAttempts.filter((attempt) => attempt.teacherDecision !== "poor_audio");

  for (const attempt of attempts) {
    const { surah, ayah, createdAt } = attempt;
    const decision = decisionOf(attempt);
    const findings = findingsOf(attempt);

    const key = `${surah}:${ayah}`;
    const entry = ayat.get(key) ?? {
      surah,
      ayah,
      tries: 0,
      accepted: 0,
      errors: 0,
      uncertain: 0,
    };
    entry.tries += 1;
    if (decision === "accepted") entry.accepted += 1;
    if (decision === "error") entry.errors += 1;
    if (decision === "uncertain") entry.uncertain += 1;
    entry.lastDecision = decision;
    entry.lastAt = createdAt;
    ayat.set(key, entry);

    // One word with the same code twice in one attempt is one mistake
    const seen = new Set();
    for (const finding of findings) {
      if (!countsAsMistake(attempt, finding)) continue;
      const mistakeKey = `${key}:${finding.wordIndex}:${finding.code}`;
      if (seen.has(mistakeKey)) continue;
      seen.add(mistakeKey);
      const mistake = mistakes.get(mistakeKey) ?? {
        surah,
        ayah,
        wordIndex: finding.wordIndex,
        code: finding.code,
        count: 0,
      };
      mistake.count += 1;
      mistake.lastAt = createdAt;
      mistakes.set(mistakeKey, mistake);
    }
  }

  const last = attempts.at(-1);
  return {
    levels: { quran: levels.quran ?? null, arabic: levels.arabic ?? null },
    lastAyah: last
      ? { surah: last.surah, ayah: last.ayah, decision: decisionOf(last), at: last.createdAt }
      : null,
    ayat: [...ayat.values()].sort((a, b) => a.surah - b.surah || a.ayah - b.ayah),
    repeatedErrors: [...mistakes.values()]
      .filter((mistake) => mistake.count >= REPEATED_AFTER)
      .sort((a, b) => b.count - a.count || b.lastAt - a.lastAt)
      .slice(0, MAX_REPEATED_ERRORS),
    // All attempts, also the ones that do not count: a teacher's decision never lowers it, so the
    // rebuild after a decision is never mistaken for an older one
    attemptCount: allAttempts.length,
  };
}

/** Builds the child's profile again and saves it. Gives back the saved profile, or null. */
export async function rebuildLearnerProfile(childId) {
  const child = await Child.findById(childId).select("familyId quranLevel arabicLevel").lean();
  if (!child) return null;

  const attempts = await QuranAttempt.find({ childId })
    .sort({ createdAt: 1, _id: 1 })
    .select("surah ayah result.decision result.findings teacherDecision teacherFindings createdAt")
    .lean();
  const profile = buildProfile(attempts, { quran: child.quranLevel, arabic: child.arabicLevel });

  try {
    // Only over a profile built from no more attempts than this one
    return await LearnerProfile.findOneAndUpdate(
      {
        childId,
        $or: [
          { attemptCount: { $lte: profile.attemptCount } },
          { attemptCount: { $exists: false } },
        ],
      },
      { $set: profile, $setOnInsert: { familyId: child.familyId } },
      { upsert: true, returnDocument: "after", runValidators: true },
    );
  } catch (error) {
    // A newer profile is already saved: the condition failed and the upsert hit the unique index
    if (error.code === 11000) return LearnerProfile.findOne({ childId });
    throw error;
  }
}

/** The same, for places where a profile problem must never stop the request. */
export async function refreshLearnerProfile(childId) {
  try {
    await rebuildLearnerProfile(childId);
  } catch (error) {
    // Ids only in the log
    console.error(`Learner profile update failed for child ${childId}: ${error.message}`);
  }
}
