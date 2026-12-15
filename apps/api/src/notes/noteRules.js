// Which teacher notes an ended Quran session gets (BE-10). Pure functions, like the session rules.
//
//   uncertain_ayah      every ayah the model was not sure about goes to the teacher (FR-QUR-006)
//   retry_limit         an ayah the child moved on from after RETRY_LIMIT wrong or unclear tries,
//                       at least one wrong: the teacher listens to the last wrong one
//                       (tajweed_taxonomy_and_feedback.md §4.1)
//   unclear_audio       the same, but every try was unclear: no recording to judge, so the teacher
//                       only marks it seen (the microphone or the room may be the problem)
//   incomplete_session  the session ran out of time: the teacher sees where it stopped (FR-QUR-007)
//   review_sample       a share of the accepted ayat, so teachers also check what the model was
//                       sure about (AP-04: a model result is always preliminary)
import { createHmac } from "node:crypto";
import { AI_ERROR_CODES } from "@tibyan/contracts";
import { retryLimitAyat, unclearAudioAyat } from "../quran/sessionRules.js";

export const NOTE_SOURCES = [
  "uncertain_ayah",
  "retry_limit",
  "unclear_audio",
  "incomplete_session",
  "review_sample",
];
/** The notes with no recording to judge: the teacher only marks them "noted". */
const NOTED_ONLY = ["incomplete_session", "unclear_audio"];
/** The notes where the teacher listens to a recording the child and the parent wait on. */
export const WAITING_SOURCES = ["uncertain_ayah", "retry_limit"];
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

  // The last try of each ayah decides which note it gets
  const lastTry = new Map();
  for (const t of session.tries) lastTry.set(t.ayah, t);
  // Unclear tries are not in session.tries, so the last one there is the last wrong try
  const uncertain = new Map();
  for (const t of session.tries) if (t.decision === "uncertain") uncertain.set(t.ayah, t);

  for (const [ayah, t] of uncertain) {
    notes.push({
      ...base,
      source: "uncertain_ayah",
      ayah,
      attemptId: t.attemptId,
      aiDecision: "uncertain",
    });
  }
  for (const ayah of retryLimitAyat(session)) {
    notes.push({
      ...base,
      source: "retry_limit",
      ayah,
      attemptId: lastTry.get(ayah).attemptId,
      aiDecision: "error",
    });
  }
  for (const ayah of unclearAudioAyat(session)) {
    notes.push({ ...base, source: "unclear_audio", ayah, attemptId: null });
  }
  for (const [ayah, t] of lastTry) {
    if (
      t.decision === "accepted" &&
      !uncertain.has(ayah) &&
      inReviewSample(t.attemptId, percent, key)
    ) {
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
