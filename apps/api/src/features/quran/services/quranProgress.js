// The Quran progress of a child for their parent (SCR-P05): where the child is, which surahs are
// done, and what the teacher still has to hear or already said. Worked out each time from the saved
// attempts, so a teacher's decision shows at once. Pure functions: the controller reads the database.
import { AYAT } from "./referenceAyat.js";
import { afterAttempt, ayatInSurah, isTimeUp, triesLeft } from "./sessionRules.js";
import { voiceView } from "../../../shared/storage/voiceFiles.js";
import { decisionOf } from "../../progress/services/learnerProfile.js";

/** The app's surahs, in order, with their names (read each time: uploaded surahs join AYAT). */
const surahsOfApp = () =>
  [...new Map(AYAT.map((ayah) => [ayah.surah, ayah])).values()].map(
    ({ surah, surahNameAr, surahNameEn }) => ({
      surah,
      name: { en: surahNameEn, ar: surahNameAr },
    }),
  );

export const surahName = (surah) =>
  surahsOfApp().find((item) => item.surah === surah)?.name ?? null;

// Rounded down, so 100 is only for a surah that is really complete
const percentOf = (done, all) => (all > 0 ? Math.floor((done / all) * 100) : 0);

/**
 * Each surah with the ayat the child got right. An ayah counts from the first time it was right, and
 * a later mistake does not take it back. An "uncertain" one counts only when the teacher says so.
 * A surah is memorized only when the child's Quran teacher marked it (`marks`), and then all of it counts.
 */
export function surahsView(attempts, waitingNotes, marks = []) {
  const markedAt = new Map(marks.map((mark) => [mark.surah, mark.markedAt]));
  return surahsOfApp().map(({ surah, name }) => {
    const mine = attempts.filter((attempt) => attempt.surah === surah);
    const right = new Set(
      mine.filter((attempt) => decisionOf(attempt) === "accepted").map(({ ayah }) => ayah),
    );

    const all = ayatInSurah(surah);
    const done = markedAt.has(surah);
    const count = done ? all : right.size;
    return {
      surah,
      name,
      status: done ? "memorized" : mine.length > 0 ? "in_progress" : "not_started",
      ayat: all,
      ayatMemorized: count,
      percent: percentOf(count, all),
      tries: mine.length,
      waitingForTeacher: waitingNotes.filter((note) => note.surah === surah).length,
      // When the teacher marked it
      memorizedAt: markedAt.get(surah) ?? null,
    };
  });
}

const MAX_WAITING = 20;

/**
 * The recitations a teacher has not decided yet, the newest first. The parent learns why each one
 * waits, but not which mistakes the AI suspects: nobody has confirmed them. `recorded` has the ids of
 * the attempts whose recording can still be played.
 */
export function waitingView(waitingNotes, attempts, recorded = new Set()) {
  const byId = new Map(attempts.map((attempt) => [String(attempt._id), attempt]));
  return waitingNotes
    .map((note) => {
      const attempt = byId.get(String(note.attemptId));
      return {
        attemptId: note.attemptId,
        surah: note.surah,
        name: surahName(note.surah),
        ayah: note.ayah,
        recordedAt: attempt?.createdAt ?? note.createdAt,
        // The AI service was down or failed, or it listened and was not sure
        reason: attempt?.aiFailure ? "not_checked" : "ai_unsure",
        status: "waiting",
        about: null,
        hasRecording: recorded.has(String(note.attemptId)),
      };
    })
    .sort((a, b) => b.recordedAt - a.recordedAt)
    .slice(0, MAX_WAITING);
}

/**
 * The surah and ayah the child is on: the last session says it, or the last attempt when it was made
 * after that session. null for a child who has not started.
 */
export function currentPlace(session, attempt) {
  const attemptIsNewer =
    attempt &&
    (!session || (session.status !== "active" && attempt.createdAt > (session.endedAt ?? 0)));
  if (attemptIsNewer) {
    const { currentAyah } = afterAttempt(
      { surah: attempt.surah, currentAyah: attempt.ayah },
      decisionOf(attempt),
      Boolean(attempt.aiFailure),
    );
    return { surah: attempt.surah, ayah: currentAyah };
  }
  return session ? { surah: session.surah, ayah: session.currentAyah } : null;
}

/** What teachers decided about each recording, who they are and what they told the parent. */
export function reviewsView(reviews, teachers, recorded = new Set()) {
  const byId = new Map(teachers.map((teacher) => [String(teacher._id), teacher]));
  return reviews.map((note) => {
    const teacher = byId.get(String(note.decidedBy));
    return {
      attemptId: note.attemptId,
      surah: note.surah,
      name: surahName(note.surah),
      ayah: note.ayah,
      decision: note.decision,
      errors: (note.errors ?? []).map(({ wordIndex, code }) => ({ wordIndex, code })),
      comment: note.comment ?? null,
      // null when the account no longer exists. The review stays.
      teacher: teacher ? { id: teacher._id, name: teacher.name ?? null } : null,
      reviewedAt: note.decidedAt,
      // The child's recording, while it is kept
      hasRecording: recorded.has(String(note.attemptId)),
      voice: voiceView(note.voice),
    };
  });
}

/** Only saved attempts still eligible for practice. Unclear audio uses a try but has no attempt ID. */
function practiceView(session, attempts, now, recorded) {
  if (session?.status !== "active" || !session.deadlineAt || isTimeUp(session, now)) return [];
  const remaining = triesLeft(session);
  if (!remaining) return [];

  const ids = new Set(
    (session.tries ?? [])
      .filter((t) => t.ayah === session.currentAyah && t.decision === "error")
      .map((t) => String(t.attemptId)),
  );
  return attempts
    .filter(
      (attempt) =>
        ids.has(String(attempt._id)) &&
        attempt.surah === session.surah &&
        attempt.ayah === session.currentAyah &&
        !attempt.teacherDecision &&
        !attempt.aiFailure &&
        attempt.result.decision === "error",
    )
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((attempt) => ({
      attemptId: attempt._id,
      ayah: attempt.ayah,
      recordedAt: attempt.createdAt,
      triesLeft: remaining,
      hasRecording: recorded.has(String(attempt._id)),
    }));
}

/** The whole answer. `attempts` without the ones a teacher could not judge (poor_audio). */
export function progressView(
  {
    attempts,
    session,
    waitingNotes,
    reviews,
    teachers,
    recorded = new Set(),
    marks = [],
    reviewer = null,
  },
  now = new Date(),
) {
  const surahs = surahsView(attempts, waitingNotes, marks);
  const latest = attempts.reduce(
    (last, attempt) => (!last || attempt.createdAt > last.createdAt ? attempt : last),
    null,
  );
  const place = currentPlace(session, latest);
  const at = place && surahs.find((item) => item.surah === place.surah);

  return {
    current: at
      ? {
          surah: at.surah,
          name: at.name,
          ayah: place.ayah,
          ayat: at.ayat,
          ayatMemorized: at.ayatMemorized,
          percent: at.percent,
        }
      : null,
    surahsMemorized: surahs.filter((item) => item.status === "memorized").length,
    // The teacher who reviews this child's recitations; null while the child has none
    reviewer,
    waitingForTeacher: waitingNotes.length,
    waiting: waitingView(waitingNotes, attempts, recorded),
    practice: practiceView(session, attempts, now, recorded),
    surahs,
    reviews: reviewsView(reviews, teachers, recorded),
  };
}
