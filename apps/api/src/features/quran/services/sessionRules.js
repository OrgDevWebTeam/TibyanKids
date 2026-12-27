// The rules of a Quran session (BE-02): one sitting where a child recites a surah ayah by ayah,
// for as long as the family's plan gives on the Quran planet today (src/features/progress/services/planetTime.js). Pure functions: no database, so every rule is easy to test and read.
//
//   active ──(the last ayah moved on from)──▶ completed
//     │
//     └──(the time is over, or the child went away)──▶ incomplete ──(next start of the same surah)──▶ resumes there
//
// accepted              → the next ayah. With a finding the AI marked for the teacher
//                          (FEEDBACK_TEACHER_REVIEW), it also goes to the teacher (teacherCheck)
// error                 → the same ayah again (FR-QUR-005)
// uncertain             → the same ayah again: the model listened and was not sure, so the child
//                          reads it once more (tajweed_taxonomy_and_feedback.md §4 rule 1)
// uncertain, AI failed  → the next ayah: the AI was down, slow or off, so nothing listened and
//                          reading again would not help. It goes to the teacher (§4 rule 4)
// unclear               → the same ayah again: the audio could not be checked (too quiet, noisy,
//                          short or long, or unreadable). Not an attempt, nothing is saved, but the
//                          session keeps it in unclearTries
// Wrong, unsure and unclear tries share one limit: RETRY_LIMIT tries of an ayah in one session, and
// the last one moves on, so the child is never stuck (FR-QUR-006, VAL-006). The ayah goes to the
// teacher with the last try that has a recording: as retry_limit when it was wrong, as
// uncertain_ayah when it was unsure, else as unclear audio (§4.1)
import { ayatInSurah } from "./referenceAyat.js";

export { ayatInSurah };

/** How long a session waits for a child who went away. The open planet speaks up every 20 seconds. */
export const AWAY_MINUTES = 10;
export const SESSION_STATES = ["active", "completed", "incomplete"];
/** Wrong, unsure and unclear tries of one ayah in a session before the child moves on. */
export const RETRY_LIMIT = 3;
/** The decision of a try whose audio could not be checked. Not one of the AI's decisions. */
export const UNCLEAR = "unclear";

/** When a session ends if the child is not heard from after this time (FR-QUR-007). */
export const deadlineFrom = (lastSeen) => new Date(lastSeen.getTime() + AWAY_MINUTES * 60 * 1000);

/** True when the session's time is over. */
export const isTimeUp = (session, now) => now.getTime() >= session.deadlineAt.getTime();

/** The last ayah of the session: its plan's, or the surah's. */
export const lastAyahOf = (session) => session.lastAyah ?? ayatInSurah(session.surah);

/** Where a new session starts: where the last one stopped if incomplete, else the first ayah. */
export function startingAyah(previous, firstAyah = 1, lastAyah = Infinity) {
  const stopped = previous?.status === "incomplete" ? previous.currentAyah : null;
  return stopped !== null && stopped >= firstAyah && stopped <= lastAyah ? stopped : firstAyah;
}

/** Why this attempt cannot count in this session, or null when it can. */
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

/** Whether an unclear recording counts in this session, and was not counted already. */
export function unclearTryCounts(session, { surah, ayah, clientAttemptId }, now) {
  return (
    session.status === "active" &&
    !isTimeUp(session, now) &&
    surah === session.surah &&
    ayah === session.currentAyah &&
    !(session.unclearTries ?? []).some((t) => t.clientAttemptId === clientAttemptId)
  );
}

/** True for a try that keeps the child on the ayah: wrong, or unsure while the AI worked. */
const triesAgain = (decision, aiFailed) =>
  decision === "error" || decision === UNCLEAR || (decision === "uncertain" && !aiFailed);

/** How many tries of this ayah count toward the limit: the wrong, unsure and unclear ones. */
const triesUsed = (session, ayah) =>
  (session.tries ?? []).filter((t) => t.ayah === ayah && triesAgain(t.decision, t.aiFailed))
    .length + (session.unclearTries ?? []).filter((t) => t.ayah === ayah).length;

/** The message of a finding the AI marked for the teacher, not for the child. */
const TEACHER_CHECK = "FEEDBACK_TEACHER_REVIEW";

/** True when an accepted result still asks the teacher to listen (policy v2). */
export const needsTeacherCheck = (result) =>
  result.decision === "accepted" &&
  (result.findings ?? []).some((f) => f.messageKey === TEACHER_CHECK);

/** True when the child has left this ayah: a later ayah, or the session is completed. */
const movedOnFrom = (session, ayah) => ayah < session.currentAyah || session.status === "completed";

/** The ayat a teacher must check, by reason (tajweed_taxonomy_and_feedback.md §4). */
export function teacherAyat(session) {
  // uncertain: the last try was unsure. retryLimit: still wrong. unclearAudio: never a clear recording.
  const lastRecorded = new Map();
  for (const t of session.tries ?? []) lastRecorded.set(t.ayah, t);

  const uncertain = [];
  const retryLimit = [];
  for (const [ayah, t] of lastRecorded) {
    if (!movedOnFrom(session, ayah)) continue;
    if (t.decision === "uncertain" || (t.decision === "accepted" && t.teacherCheck)) {
      uncertain.push(ayah);
    }
    if (t.decision === "error" && triesUsed(session, ayah) >= RETRY_LIMIT) retryLimit.push(ayah);
  }
  const unclearAudio = [...new Set((session.unclearTries ?? []).map((t) => t.ayah))].filter(
    (ayah) => !lastRecorded.has(ayah) && triesUsed(session, ayah) >= RETRY_LIMIT,
  );
  return { uncertain, retryLimit, unclearAudio };
}

/** Where the session goes after a try with this decision. */
export function afterAttempt(session, decision, aiFailed = false) {
  const again = triesAgain(decision, aiFailed);
  const lastTry = again && triesUsed(session, session.currentAyah) + 1 >= RETRY_LIMIT;
  if (again && !lastTry) {
    return { status: "active", currentAyah: session.currentAyah };
  }
  if (session.currentAyah >= lastAyahOf(session)) {
    return { status: "completed", currentAyah: session.currentAyah };
  }
  return { status: "active", currentAyah: session.currentAyah + 1 };
}

/** The remaining allowance belongs to this session's current ayah. */
export function triesLeft(session) {
  return Math.max(0, RETRY_LIMIT - triesUsed(session, session.currentAyah));
}
