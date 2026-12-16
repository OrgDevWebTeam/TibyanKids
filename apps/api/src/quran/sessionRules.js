// The rules of a Quran session (BE-02): one sitting where a child recites a surah ayah by ayah,
// for at most 10 minutes. Pure functions: no database, so every rule is easy to test and read.
//
//   active ──(the last ayah accepted or uncertain)──▶ completed
//     │
//     └──(10 minutes are over)──▶ incomplete ──(next start of the same surah)──▶ resumes there
//
// accepted or uncertain → the next ayah. "uncertain" goes to the teacher, so the child is never
//                          stuck because the checker is not sure (FR-QUR-006, VAL-006)
// error                 → the same ayah again (FR-QUR-005)
// unclear               → the same ayah again: the audio could not be checked (too quiet, noisy,
//                          short or long, or unreadable). Not an attempt, nothing is saved, but the
//                          session keeps it in unclearTries
// Wrong and unclear tries share one limit: RETRY_LIMIT tries of an ayah in one session, and the
// last one moves on. The ayah goes to the teacher: with a wrong try's recording when there was one
// (retry_limit), else as unclear audio (tajweed_taxonomy_and_feedback.md §4.1)
import { PROTOTYPE_AYAT } from "../validations/recitationValidation.js";

export const SESSION_MINUTES = 10;
export const SESSION_STATES = ["active", "completed", "incomplete"];
export const MOVES_ON = ["accepted", "uncertain"];
/** Wrong and unclear tries of one ayah in a session before the child moves on. */
export const RETRY_LIMIT = 3;
/** The decision of a try whose audio could not be checked. Not one of the AI's decisions. */
export const UNCLEAR = "unclear";

/** How many ayat the surah has in the prototype (0 for a surah that is not in it). */
export const ayatInSurah = (surah) => PROTOTYPE_AYAT[surah] ?? 0;

/** When a session started at this time must end (FR-QUR-007). */
export const deadlineFrom = (startedAt) =>
  new Date(startedAt.getTime() + SESSION_MINUTES * 60 * 1000);

/** True when the session's time is over. */
export const isTimeUp = (session, now) => now.getTime() >= session.deadlineAt.getTime();

/**
 * The ayah a new session starts at: where the last session of this surah stopped if it was
 * incomplete (FR-QUR-007), otherwise the first ayah.
 */
export const startingAyah = (previous) =>
  previous?.status === "incomplete" ? previous.currentAyah : 1;

/**
 * Why this attempt cannot count in this session, or null when it can. The attempt must be the
 * child's, for the ayah the session is on, made during the session, and not counted already.
 */
export function attemptProblem(session, attempt, now) {
  if (session.status !== "active") return "session_ended";
  if (isTimeUp(session, now)) return "time_up";
  if (String(attempt.childId) !== String(session.childId)) return "not_found";
  if ((session.tries ?? []).some((t) => String(t.attemptId) === String(attempt._id))) {
    return "already_counted";
  }
  if (attempt.surah !== session.surah || attempt.ayah !== session.currentAyah) {
    return "wrong_ayah";
  }
  if (attempt.createdAt < session.startedAt) return "before_session";
  return null;
}

/**
 * True when an unclear recording counts in this session: the session is running, the recording is
 * of the ayah it is on, and this recording (its clientAttemptId) was not counted already.
 */
export function unclearTryCounts(session, { surah, ayah, clientAttemptId }, now) {
  return (
    session.status === "active" &&
    !isTimeUp(session, now) &&
    surah === session.surah &&
    ayah === session.currentAyah &&
    !(session.unclearTries ?? []).some((t) => t.clientAttemptId === clientAttemptId)
  );
}

/** How many tries of this ayah the checker found wrong in the session. */
const wrongTries = (session, ayah) =>
  (session.tries ?? []).filter((t) => t.ayah === ayah && t.decision === "error").length;

/** How many tries of this ayah count toward the limit: the wrong ones and the unclear ones. */
const triesUsed = (session, ayah) =>
  wrongTries(session, ayah) + (session.unclearTries ?? []).filter((t) => t.ayah === ayah).length;

/** The ayat of the session the child moved on from after RETRY_LIMIT wrong or unclear tries. */
function limitAyat(session) {
  const tried = [...(session.tries ?? []), ...(session.unclearTries ?? [])];
  const ayat = new Set(tried.map((t) => t.ayah));
  return [...ayat].filter((ayah) => triesUsed(session, ayah) >= RETRY_LIMIT);
}

/** The ayat moved on from after the retry limit with at least one wrong try: retry_limit notes. */
export const retryLimitAyat = (session) =>
  limitAyat(session).filter((ayah) => wrongTries(session, ayah) > 0);

/** The ayat moved on from after the retry limit with only unclear tries: unclear_audio notes. */
export const unclearAudioAyat = (session) =>
  limitAyat(session).filter((ayah) => wrongTries(session, ayah) === 0);

/** Where the session goes after a try with this decision (an AI decision, or UNCLEAR). */
export function afterAttempt(session, decision) {
  const counts = decision === "error" || decision === UNCLEAR;
  const lastTry = counts && triesUsed(session, session.currentAyah) + 1 >= RETRY_LIMIT;
  if (!MOVES_ON.includes(decision) && !lastTry) {
    return { status: "active", currentAyah: session.currentAyah };
  }
  if (session.currentAyah >= ayatInSurah(session.surah)) {
    return { status: "completed", currentAyah: session.currentAyah };
  }
  return { status: "active", currentAyah: session.currentAyah + 1 };
}

/** The remaining allowance belongs to this session's current ayah. */
export function triesLeft(session) {
  return Math.max(0, RETRY_LIMIT - triesUsed(session, session.currentAyah));
}
