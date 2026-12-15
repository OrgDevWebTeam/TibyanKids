// Teachers' decisions on notes (BE-10) as labelled data for the AI evaluation (AI-08). Pure functions.
//
// One row per closed note on an attempt: what the model said, what the teacher decided, and the
// mistakes the teacher named. Only the fields in LABEL_FIELDS leave this module: no family, child
// or teacher id, no audio, no transcript, no free text (NFR-OBS-001, SEC-011).
//
// Notes are made for "uncertain" ayat, for a sample of "accepted" ones, and for "error" ayat the
// child moved on from after the retry limit (noteRules.js). So notes measure false accepts
// (review_sample accepted -> needs_practice), unneeded teacher reviews (uncertain_ayah -> correct)
// and false rejects (retry_limit error -> correct), the last ones only after repeated wrong tries.
//
// Rows are NOT filtered by consent (SEC-017: ConsentRecord has no model-use field yet), so they may
// be used only to evaluate the live model, never for training (AI-05).
import { AI_CATEGORIES } from "@tibyan/contracts";
import { categoryOf, TEACHER_ERROR_CODES } from "./noteRules.js";

export const LABEL_FIELDS = [
  "attemptId",
  "surah",
  "ayah",
  "level",
  "source",
  "aiDecision",
  "model",
  "modelVersion",
  "decision",
  "errors",
  "audioUsable",
  "errorCodes",
  "categories",
];

// The teacher decisions a row can have; "noted" (a session that ran out of time) is not a label
export const LABEL_DECISIONS = ["correct", "needs_practice", "poor_audio"];
export const AI_NOTE_DECISIONS = ["accepted", "uncertain", "error"];

const KNOWN_CODES = new Set(TEACHER_ERROR_CODES);

const isWordIndex = (value) => Number.isInteger(value) && value >= 1;

/**
 * The teacher's errors as labels, ERR_TECH_* and unknown codes left out (counted in `dropped`):
 *   errors      { wordIndex, code } pairs, once each, by word then code; a pair whose wordIndex is
 *               not a whole number >= 1 is left out (counted in `droppedPairs`)
 *   errorCodes  the codes, once each, sorted
 *   categories  their categories, in the contract's order
 */
export function errorLabels(errors) {
  const codes = new Set();
  const pairs = new Map();
  let dropped = 0;
  let droppedPairs = 0;
  for (const error of errors ?? []) {
    const code = String(error?.code ?? "");
    if (!KNOWN_CODES.has(code)) {
      dropped += 1;
      continue;
    }
    codes.add(code);
    const wordIndex = error.wordIndex;
    if (isWordIndex(wordIndex)) pairs.set(`${wordIndex}:${code}`, { wordIndex, code });
    else droppedPairs += 1;
  }
  const errorCodes = [...codes].sort();
  const found = new Set(errorCodes.map(categoryOf));
  const categories = AI_CATEGORIES.filter((category) => found.has(category));
  const sortedPairs = [...pairs.values()].sort(
    (a, b) => a.wordIndex - b.wordIndex || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0),
  );
  return { errors: sortedPairs, errorCodes, categories, dropped, droppedPairs };
}

/**
 * One label row for a note and its attempt, or the reason it has none:
 *   open           the teacher has not decided yet
 *   no_attempt     no attempt to label (a session that ran out of time, or "noted")
 *   no_saved_attempt the attempt is not in the database any more (deleted with the child's data)
 *   unknown_value  a decision this script does not know
 */
export function labelRowFor(note, attempt) {
  if (note.status !== "closed") return { skip: "open" };
  if (!note.attemptId || note.source === "incomplete_session" || note.decision === "noted") {
    return { skip: "no_attempt" };
  }
  if (!LABEL_DECISIONS.includes(note.decision) || !AI_NOTE_DECISIONS.includes(note.aiDecision)) {
    return { skip: "unknown_value" };
  }
  if (!attempt) return { skip: "no_saved_attempt" };

  // Mistakes are named only with "needs_practice" (teacherNoteController.decideNote)
  const { errors, errorCodes, categories, dropped, droppedPairs } =
    note.decision === "needs_practice"
      ? errorLabels(note.errors)
      : { errors: [], errorCodes: [], categories: [], dropped: 0, droppedPairs: 0 };

  const row = {
    attemptId: String(note.attemptId),
    surah: note.surah,
    ayah: note.ayah,
    level: attempt.level ?? null,
    source: note.source,
    aiDecision: note.aiDecision,
    model: attempt.result?.model ?? null,
    modelVersion: attempt.result?.modelVersion ?? null,
    decision: note.decision,
    errors,
    audioUsable: note.decision !== "poor_audio",
    errorCodes,
    categories,
  };
  return { row, droppedCodes: dropped, droppedPairs };
}

/** The rows of all notes, and counts of what was left out. `attempts` maps attempt id to attempt. */
export function labelRows(notes, attempts) {
  const rows = [];
  const skipped = { open: 0, no_attempt: 0, no_saved_attempt: 0, unknown_value: 0 };
  let droppedCodes = 0;
  let droppedPairs = 0;
  for (const note of notes) {
    const attempt = note.attemptId ? attempts.get(String(note.attemptId)) : undefined;
    const result = labelRowFor(note, attempt);
    if (result.skip) {
      skipped[result.skip] += 1;
      continue;
    }
    rows.push(result.row);
    droppedCodes += result.droppedCodes;
    droppedPairs += result.droppedPairs;
  }
  return { rows, skipped, droppedCodes, droppedPairs };
}

const emptyMatrix = () => ({
  accepted: { correct: 0, needs_practice: 0 },
  uncertain: { correct: 0, needs_practice: 0 },
  error: { correct: 0, needs_practice: 0 },
});

/**
 * Counts for the evaluation report (AI-07), per model and version, from usable recordings only:
 *   matrix               model decision x teacher decision
 *   falseAccepts         review_sample: the model accepted, the teacher found a mistake
 *   unneededReviews      uncertain_ayah: the model was unsure, the teacher found the reading correct
 *   falseRejects         retry_limit: the model said wrong, the teacher found the reading correct
 *   needsPracticeByCategory  how many needs_practice rows name each category
 * and, apart, poor_audio rows: they are not in the matrix. When the model had accepted them, the
 * quality gate let a recording through that a teacher could not judge.
 */
export function confusionSummary(rows) {
  const byModel = {};
  const poorAudio = { total: 0, aiAccepted: 0, aiUncertain: 0, aiError: 0 };

  for (const row of rows) {
    if (!row.audioUsable) {
      poorAudio.total += 1;
      if (row.aiDecision === "accepted") poorAudio.aiAccepted += 1;
      if (row.aiDecision === "uncertain") poorAudio.aiUncertain += 1;
      if (row.aiDecision === "error") poorAudio.aiError += 1;
      continue;
    }
    const key = `${row.model ?? "unknown"}@${row.modelVersion ?? "unknown"}`;
    byModel[key] ??= {
      model: row.model ?? null,
      modelVersion: row.modelVersion ?? null,
      rows: 0,
      matrix: emptyMatrix(),
      falseAccepts: 0,
      unneededReviews: 0,
      falseRejects: 0,
      needsPracticeByCategory: Object.fromEntries(AI_CATEGORIES.map((c) => [c, 0])),
    };
    const summary = byModel[key];
    summary.rows += 1;
    summary.matrix[row.aiDecision][row.decision] += 1;
    if (row.source === "review_sample" && row.decision === "needs_practice") {
      summary.falseAccepts += 1;
    }
    if (row.source === "uncertain_ayah" && row.decision === "correct") {
      summary.unneededReviews += 1;
    }
    if (row.source === "retry_limit" && row.decision === "correct") {
      summary.falseRejects += 1;
    }
    if (row.decision === "needs_practice") {
      for (const category of row.categories) summary.needsPracticeByCategory[category] += 1;
    }
  }
  return { byModel, poorAudio };
}

/** The row with only the allowed fields, in their order: the last guard before a row is written. */
export function allowedFieldsOnly(row) {
  return Object.fromEntries(LABEL_FIELDS.map((field) => [field, row[field] ?? null]));
}
