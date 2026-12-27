// Which teacher notes there are. Those of an Arabic reading (unsure_reading: the last of 3 tries was
// not sure; reading_limit: it was wrong) are made in src/features/arabic/services/arabicReviews.js.
// Which teacher notes an ended Quran session gets (BE-10). Pure functions, like the session rules.
//
//   uncertain_ayah      an ayah the child moved on from after an unsure try: the last of
//                       RETRY_LIMIT tries, or the AI failed (FR-QUR-006). Also an accepted try with
//                       a finding the AI marked for the teacher (policy v2), kept with aiDecision
//                       "uncertain" as before v2, so the teacher labels stay comparable. The teacher
//                       listens to it
//   retry_limit         an ayah the child moved on from after RETRY_LIMIT tries, the last one with a
//                       recording wrong: the teacher listens to it (tajweed_taxonomy_and_feedback.md
//                       §4.1). Kept apart from uncertain_ayah: a "correct" here is a false reject
//   unclear_audio       the limit with every try unclear: no recording to judge, so the teacher only
//                       marks it seen (the microphone or the room may be the problem)
// Nothing while the child was still trying, and nothing when a later try was accepted.
//   incomplete_session  the session ran out of time: the teacher sees where it stopped (FR-QUR-007)
//   review_sample       a share of the accepted ayat, so teachers also check what the model was
//                       sure about (AP-04: a model result is always preliminary)
import { createHmac } from "node:crypto";
import { AI_ERROR_CODES } from "@tibyan/contracts";
import { teacherAyat } from "../../quran/services/sessionRules.js";

/** The notes about an Arabic word or sentence read aloud; every other note is about the Quran. */
export const ARABIC_SOURCES = ["unsure_reading", "reading_limit"];
export const subjectOf = (source) => (ARABIC_SOURCES.includes(source) ? "arabic" : "quran");

export const NOTE_SOURCES = [
  "uncertain_ayah",
  "retry_limit",
  "unclear_audio",
  "incomplete_session",
  "review_sample",
  ...ARABIC_SOURCES,
];
/** The notes with no recording to judge: the teacher only marks them "noted". */
const NOTED_ONLY = ["incomplete_session", "unclear_audio"];
/** The notes where the teacher listens to a recording the child and the parent wait on. */
export const QURAN_WAITING_SOURCES = ["uncertain_ayah", "retry_limit"];
export const WAITING_SOURCES = [...QURAN_WAITING_SOURCES, ...ARABIC_SOURCES];
// The labels of the teacher review screen (SCR-T02, tajweed_taxonomy_and_feedback.md §4.2, and
// teacher_annotation_guide.md §2), and "noted" for a session that ran out of time or unclear audio
export const NOTE_DECISIONS = ["correct", "needs_practice", "poor_audio", "noted"];

// The codes a teacher can name. Technical codes are the model's, never the child's.
export const TEACHER_ERROR_CODES = AI_ERROR_CODES.filter((code) => !code.startsWith("ERR_TECH_"));
export const MAX_TEACHER_ERRORS = 20;

// What a teacher can write to the parent with a decision (FR-QUR-006)
export const TEACHER_COMMENT_MAX = 500;

/** The decisions a teacher can give a note of this source. */
export const decisionsFor = (source) =>
  NOTED_ONLY.includes(source) ? ["noted"] : ["correct", "needs_practice", "poor_audio"];

/**
 * What a decision means for the attempt: the teacher's decision wins over the model's.
 *   correct         the ayah counts as done
 *   needs_practice  a real mistake: practised again
 *   poor_audio      the recording could not be judged: not the child's error, it does not count
 */
export const attemptDecisionFor = (decision) =>
  ({ correct: "accepted", needs_practice: "error", poor_audio: "poor_audio" })[decision] ?? null;

/** The category of an error code, from its prefix (the taxonomy: ERR_MEM, ERR_PRON, ERR_TAJ). */
export const categoryOf = (code) =>
  ({ MEM: "memorization", PRON: "pronunciation", TAJ: "tajweed" })[code.split("_")[1]];

/**
 * True when this attempt is in the review sample. A keyed hash of the attempt id decides, so the
 * same attempt is always in or out (a job that runs twice picks the same ones) and nobody can
 * choose which attempts are checked.
 */
export function inReviewSample(attemptId, percent, key) {
  if (percent <= 0) return false;
  if (percent >= 100) return true;
  const hash = createHmac("sha256", key).update(String(attemptId)).digest();
  return hash.readUInt32BE(0) / 2 ** 32 < percent / 100;
}

/** The notes of one ended session (without ids of the family, added by the caller). */
export function notesFor(session, { percent, key }) {
  const notes = [];
  const base = { sessionId: session._id, surah: session.surah };

  // The last try with a recording of each ayah: unclear tries are not in session.tries
  const lastTry = new Map();
  for (const t of session.tries) lastTry.set(t.ayah, t);
  const { uncertain, retryLimit, unclearAudio } = teacherAyat(session);

  for (const ayah of uncertain) {
    notes.push({
      ...base,
      source: "uncertain_ayah",
      ayah,
      attemptId: lastTry.get(ayah).attemptId,
      aiDecision: "uncertain",
    });
  }
  for (const ayah of retryLimit) {
    notes.push({
      ...base,
      source: "retry_limit",
      ayah,
      attemptId: lastTry.get(ayah).attemptId,
      aiDecision: "error",
    });
  }
  for (const ayah of unclearAudio) {
    notes.push({ ...base, source: "unclear_audio", ayah, attemptId: null });
  }
  for (const [ayah, t] of lastTry) {
    // Not one already sent for the teacher check: the sample stays a random one (AP-04)
    if (t.decision === "accepted" && !t.teacherCheck && inReviewSample(t.attemptId, percent, key)) {
      notes.push({
        ...base,
        source: "review_sample",
        ayah,
        attemptId: t.attemptId,
        aiDecision: "accepted",
      });
    }
  }
  if (session.status === "incomplete") {
    notes.push({
      ...base,
      source: "incomplete_session",
      ayah: session.currentAyah,
      attemptId: null,
    });
  }
  return notes.sort((a, b) => a.ayah - b.ayah || a.source.localeCompare(b.source));
}
