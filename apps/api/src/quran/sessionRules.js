// The rules of a Quran session (BE-02): one sitting where a child recites a surah ayah by ayah,
// for at most 10 minutes. Pure functions: no database, so every rule is easy to test and read.
//
//   active ──(the last ayah accepted or uncertain)──▶ completed
//     │
//     └──(10 minutes are over)──▶ incomplete ──(next start of the same surah)──▶ resumes there
//
// accepted or uncertain → the next ayah. "uncertain" goes to the teacher, so the child is never
//                          stuck because the checker is not sure (FR-QUR-006, VAL-006)
// error                 → the same ayah again: no moving on until it is correct (FR-QUR-005)
import { PROTOTYPE_AYAT } from "../validations/recitationValidation.js";

export const SESSION_MINUTES = 10;
export const SESSION_STATES = ["active", "completed", "incomplete"];
export const MOVES_ON = ["accepted", "uncertain"];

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

/** Where the session goes after an attempt with this decision. */
export function afterAttempt(session, decision) {
  if (!MOVES_ON.includes(decision)) {
    return { status: "active", currentAyah: session.currentAyah };
  }
  if (session.currentAyah >= ayatInSurah(session.surah)) {
    return { status: "completed", currentAyah: session.currentAyah };
  }
  return { status: "active", currentAyah: session.currentAyah + 1 };
}
