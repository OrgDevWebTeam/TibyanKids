// Writes the teachers' saved decisions on notes (BE-10) as labelled data for the AI evaluation
// (AI-08, src/features/teaching/services/teacherLabels.js). Run from apps/api with the settings of the environment:
//   node --env-file=.env scripts/export-teacher-labels.js [--out <file>]
// It only reads: nothing is changed. It prints counts only, never ids.
// The file holds only the fields in LABEL_FIELDS: no family, child or teacher id, no audio, no
// transcript. By default it goes to apps/api/exports/ (ignored by git), wherever the script is run
// from. With --out, keep the file outside the repository or in apps/api/exports/: the script warns
// when it is anywhere else in the repository, where git would not ignore it (public repo).
// The file is sensitive: attemptId links each row back to a child through the database. Keep it on
// the machine that made it; never share, upload or commit it.
// The rows are NOT filtered by consent (SEC-017): ConsentRecord has no model-use field yet. So the
// file may be used only to evaluate the live model, never for training (AI-05). Before anyone joins
// attemptId to audio for training, a consent filter is required.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import dns from "node:dns";
import mongoose from "mongoose";
import QuranAttempt from "../src/features/quran/models/QuranAttempt.js";
import TeacherNote from "../src/features/teaching/models/TeacherNote.js";
import { ARABIC_SOURCES } from "../src/features/teaching/services/noteRules.js";
import {
  allowedFieldsOnly,
  confusionSummary,
  labelRows,
} from "../src/features/teaching/services/teacherLabels.js";

// Only what the rows need is read from the database
const NOTE_FIELDS = "status source surah ayah attemptId aiDecision decision errors";
const ATTEMPT_FIELDS = "level result.model result.modelVersion";

/** Reads the notes and their attempts, writes the rows to `out`, returns the counts and the summary. */
export async function exportTeacherLabels(out) {
  const notes = await TeacherNote.find({ source: { $nin: ARABIC_SOURCES } })
    .select(NOTE_FIELDS)
    .lean();
  const ids = [...new Set(notes.filter((n) => n.attemptId).map((n) => String(n.attemptId)))];
  const attempts = new Map(
    (
      await QuranAttempt.find({ _id: { $in: ids } })
        .select(ATTEMPT_FIELDS)
        .lean()
    ).map((a) => [String(a._id), a]),
  );

  const { rows, skipped, droppedCodes, droppedPairs } = labelRows(notes, attempts);
  await mkdir(path.dirname(out), { recursive: true });
  const lines = rows.map((row) => JSON.stringify(allowedFieldsOnly(row)));
  await writeFile(out, lines.length ? `${lines.join("\n")}\n` : "");

  return {
    notes: notes.length,
    rows: rows.length,
    skipped,
    droppedCodes,
    droppedPairs,
    summary: confusionSummary(rows),
  };
}

// apps/api/exports/ and the repository root, from this file: the same from any directory
export const EXPORTS_DIR = fileURLToPath(new URL("../exports/", import.meta.url));
const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));

/** The --out argument, or apps/api/exports/teacher-labels-<date>.jsonl. */
export function outputPath(argv, now = new Date()) {
  const at = argv.indexOf("--out");
  if (at !== -1 && argv[at + 1]) return path.resolve(argv[at + 1]);
  return path.join(EXPORTS_DIR, `teacher-labels-${now.toISOString().slice(0, 10)}.jsonl`);
}

const isInside = (folder, file) => {
  const relative = path.relative(folder, file);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
};

/** True when the file is in the repository but not in apps/api/exports/, so git would not ignore it. */
export function outsideIgnoredFolder(file) {
  return isInside(REPO_ROOT, file) && !isInside(EXPORTS_DIR, file);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { default: config } = await import("../src/shared/settings/env.js");
  const out = outputPath(process.argv.slice(2));
  if (outsideIgnoredFolder(out)) {
    process.stderr.write(
      "Warning: the file is in the repository outside apps/api/exports/, so git does not ignore it. " +
        "Never commit it: it links to children through attemptId.\n",
    );
  }

  dns.setServers(["8.8.8.8", "1.1.1.1"]);
  await mongoose.connect(config.databaseUrl, { autoIndex: false, autoCreate: false });
  try {
    const counts = await exportTeacherLabels(out);
    process.stdout.write(`${JSON.stringify(counts, null, 2)}\n`);
    process.stdout.write(`Written: ${path.relative(process.cwd(), out)}\n`);
  } finally {
    await mongoose.disconnect();
  }
}
