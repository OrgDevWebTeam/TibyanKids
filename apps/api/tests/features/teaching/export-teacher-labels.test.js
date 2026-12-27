// The export of teachers' decisions (AI-08) on saved notes, in a throwaway database. Synthetic data.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import {
  EXPORTS_DIR,
  exportTeacherLabels,
  outputPath,
  outsideIgnoredFolder,
} from "../../../scripts/export-teacher-labels.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import TeacherNote from "../../../src/features/teaching/models/TeacherNote.js";
import { LABEL_FIELDS } from "../../../src/features/teaching/services/teacherLabels.js";
import { connectTestDb, clearTestDb, disconnectTestDb } from "../../helpers/db.js";

describe("exporting teacher labels (AI-08)", () => {
  let folder;
  const id = () => new mongoose.Types.ObjectId();
  const familyId = id();
  const childId = id();
  const teacherId = id();
  const sessionId = id();

  before(async () => {
    await connectTestDb();
    folder = await mkdtemp(path.join(tmpdir(), "labels-"));
  });
  after(async () => {
    await disconnectTestDb();
    await rm(folder, { recursive: true, force: true });
  });
  beforeEach(clearTestDb);

  // Written directly: the attempt's family check and the session job are not what is tested here
  const saveAttempt = async (decision) => {
    const _id = id();
    await QuranAttempt.collection.insertOne({
      _id,
      familyId,
      childId,
      clientAttemptId: String(_id),
      surah: 112,
      ayah: 1,
      level: "intermediate",
      result: {
        model: "whisper-quran",
        modelVersion: "synthetic-version-1",
        decision,
        quality: "ok",
        findings: [],
        processingMs: 1,
      },
    });
    return _id;
  };
  const saveNote = (fields) =>
    TeacherNote.collection.insertOne({
      familyId,
      childId,
      sessionId,
      surah: 112,
      status: "closed",
      errors: [],
      decidedBy: teacherId,
      decidedAt: new Date(),
      ...fields,
    });

  it("writes one row per decided attempt, with allowed fields only, and counts the rest", async () => {
    await saveNote({
      source: "review_sample",
      ayah: 1,
      attemptId: await saveAttempt("accepted"),
      aiDecision: "accepted",
      decision: "needs_practice",
      // Written for the parent, about a child: it must not reach the file
      comment: "Private words",
      // A saved subdocument can carry an _id: it must not reach the file
      errors: [
        { _id: id(), wordIndex: 5, code: "ERR_MEM_OMISSION" },
        { _id: id(), wordIndex: 2, code: "ERR_PRON_HARAKA" },
      ],
    });
    await saveNote({
      source: "uncertain_ayah",
      ayah: 2,
      attemptId: await saveAttempt("uncertain"),
      aiDecision: "uncertain",
      decision: "correct",
    });
    await saveNote({
      source: "uncertain_ayah",
      ayah: 3,
      attemptId: await saveAttempt("uncertain"),
      aiDecision: "uncertain",
      decision: "poor_audio",
    });
    await saveNote({
      source: "uncertain_ayah",
      ayah: 4,
      attemptId: await saveAttempt("uncertain"),
      aiDecision: "uncertain",
      status: "open",
      decision: null,
    });
    await saveNote({
      source: "incomplete_session",
      ayah: 5,
      attemptId: null,
      aiDecision: null,
      decision: "noted",
    });

    const out = path.join(folder, "labels.jsonl");
    const counts = await exportTeacherLabels(out);

    assert.equal(counts.notes, 5);
    assert.equal(counts.rows, 3);
    assert.deepEqual(counts.skipped, {
      open: 1,
      no_attempt: 1,
      no_saved_attempt: 0,
      unknown_value: 0,
    });
    const summary = counts.summary.byModel["whisper-quran@synthetic-version-1"];
    assert.equal(summary.falseAccepts, 1);
    assert.equal(summary.unneededReviews, 1);
    assert.deepEqual(counts.summary.poorAudio, {
      total: 1,
      aiAccepted: 0,
      aiUncertain: 1,
      aiError: 0,
    });

    const text = await readFile(out, "utf8");
    const rows = text.trim().split("\n").map(JSON.parse);
    assert.equal(rows.length, 3);
    for (const r of rows) {
      assert.deepEqual(Object.keys(r), LABEL_FIELDS);
      for (const pair of r.errors) assert.deepEqual(Object.keys(pair), ["wordIndex", "code"]);
    }
    for (const secret of [familyId, childId, teacherId, sessionId]) {
      assert.equal(text.includes(String(secret)), false);
    }
    assert.equal(text.includes("_id"), false);
    assert.equal(text.includes("Private words"), false);
    assert.equal(text.includes("comment"), false);
    assert.deepEqual(
      rows.map((r) => [r.ayah, r.decision, r.audioUsable, r.errors, r.errorCodes]),
      [
        [
          1,
          "needs_practice",
          true,
          [
            { wordIndex: 2, code: "ERR_PRON_HARAKA" },
            { wordIndex: 5, code: "ERR_MEM_OMISSION" },
          ],
          ["ERR_MEM_OMISSION", "ERR_PRON_HARAKA"],
        ],
        [2, "correct", true, [], []],
        [3, "poor_audio", false, [], []],
      ],
    );
  });

  it("no notes write an empty file", async () => {
    const out = path.join(folder, "nested", "empty.jsonl");
    const counts = await exportTeacherLabels(out);
    assert.equal(counts.rows, 0);
    assert.equal(await readFile(out, "utf8"), "");
  });

  it("the file goes to apps/api/exports/ unless --out is given, from any directory", () => {
    const day = new Date("2026-12-07T10:00:00Z");
    const ending = path.join("apps", "api", "exports", "teacher-labels-2026-12-07.jsonl");
    const start = process.cwd();
    try {
      for (const where of [start, path.resolve(start, ".."), tmpdir()]) {
        process.chdir(where);
        const out = outputPath([], day);
        assert.ok(out.endsWith(ending), out);
        assert.equal(out, path.join(EXPORTS_DIR, "teacher-labels-2026-12-07.jsonl"));
      }
    } finally {
      process.chdir(start);
    }
    assert.equal(outputPath(["--out", "x/y.jsonl"], day), path.resolve("x/y.jsonl"));
  });

  it("warns only for a file in the repository outside apps/api/exports/", () => {
    const repo = path.resolve(EXPORTS_DIR, "..", "..", "..");
    assert.equal(outsideIgnoredFolder(path.join(EXPORTS_DIR, "labels.jsonl")), false);
    assert.equal(outsideIgnoredFolder(path.join(EXPORTS_DIR, "sub", "labels.jsonl")), false);
    assert.equal(outsideIgnoredFolder(path.join(tmpdir(), "labels.jsonl")), false);
    assert.equal(outsideIgnoredFolder(path.join(repo, "exports", "labels.jsonl")), true);
    assert.equal(outsideIgnoredFolder(path.join(repo, "apps", "api", "labels.jsonl")), true);
    assert.equal(outsideIgnoredFolder(path.join(repo, "labels.jsonl")), true);
  });
});
