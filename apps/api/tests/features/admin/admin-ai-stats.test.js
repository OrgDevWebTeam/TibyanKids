import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";

import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";

import Child from "../../../src/features/children/models/Child.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import ArabicAttempt from "../../../src/features/arabic/models/ArabicAttempt.js";
import TeacherNote from "../../../src/features/teaching/models/TeacherNote.js";

const PATH = "/admin/ai-stats";
const WINDOW = "?from=2026-02-01&to=2026-02-03";

describe("admin AI statistics (AI-06)", () => {
  let admin;
  let parent;
  let teacher;
  let child;

  function result(decision, processingMs = 100) {
    return {
      decision,
      model: "test-model",
      modelVersion: "1.0",
      processingMs,
      findings: [],
    };
  }

  async function addQuran(level, decision, processingMs, aiFailure = null) {
    await QuranAttempt.collection.insertOne({
      familyId: child.familyId,
      childId: child._id,
      clientAttemptId: randomUUID(),
      surah: 112,
      ayah: 1,
      level,
      result: result(decision, processingMs),
      aiFailure,
      createdAt: new Date("2026-02-01T10:00:00Z"),
    });
  }

  async function addArabic(stage, savedResult) {
    await ArabicAttempt.collection.insertOne({
      familyId: child.familyId,
      childId: child._id,
      clientAttemptId: randomUUID(),
      stage,
      result: savedResult,
      aiFailure: null,
      createdAt: new Date("2026-02-01T11:00:00Z"),
    });
  }

  async function addNote({ source, status, decision = null, createdAt, decidedAt = null }) {
    await TeacherNote.collection.insertOne({
      familyId: child.familyId,
      childId: child._id,
      sessionId: new mongoose.Types.ObjectId(),
      attemptId: new mongoose.Types.ObjectId(),
      source,
      status,
      decision,
      createdAt: new Date(createdAt),
      decidedAt: decidedAt ? new Date(decidedAt) : null,
    });
  }

  before(async () => {
    await startTestApp();

    admin = await makeStaff("platform_admin");
    teacher = await makeStaff("teacher");
    parent = await registerParent();

    const made = await createChild(parent.token);
    child = await Child.findById(made.id);

    // Five beginner attempts: rates and latency are visible.
    await addQuran("beginner", "accepted", 100);
    await addQuran("beginner", "accepted", 200);
    await addQuran("beginner", "error", 300);
    await addQuran("beginner", "uncertain", 400, "timeout");
    await addQuran("beginner", "accepted", 500);

    // Two intermediate attempts: rates and latency are hidden.
    await addQuran("intermediate", "accepted", 150);
    await addQuran("intermediate", "uncertain", 250);

    // Only these two Arabic attempts should count.
    await addArabic("words", result("accepted", 120));
    await addArabic("words", result("uncertain", 240));

    // These attempts must not count.
    await addArabic("words", null);
    await addArabic("letters", result("accepted", 100));

    // Opened before the window, decided inside it.
    await addNote({
      source: "uncertain_ayah",
      status: "closed",
      decision: "correct",
      createdAt: "2026-01-31T10:00:00Z",
      decidedAt: "2026-02-01T10:00:00Z",
    });

    // Opened inside the window, decided after it.
    await addNote({
      source: "review_sample",
      status: "closed",
      decision: "needs_practice",
      createdAt: "2026-02-01T12:00:00Z",
      decidedAt: "2026-02-04T12:00:00Z",
    });

    // Opened inside the window and still open.
    await addNote({
      source: "uncertain_ayah",
      status: "open",
      createdAt: "2026-02-01T13:00:00Z",
    });

    // Not about the model (no recording to judge): left out of every count
    await addNote({ source: "unclear_audio", status: "open", createdAt: "2026-02-01T14:00:00Z" });
    await addNote({
      source: "unclear_audio",
      status: "closed",
      decision: "noted",
      createdAt: "2026-02-01T14:00:00Z",
      decidedAt: "2026-02-01T15:00:00Z",
    });
  });

  after(stopTestApp);

  async function getStats() {
    const res = await api(`${PATH}${WINDOW}`, {
      token: admin.token,
    });

    assert.equal(res.status, 200, JSON.stringify(res.json));
    return res.json;
  }

  it("refuses anonymous users, parents and teachers", async () => {
    assert.equal((await api(PATH)).status, 401);

    assert.equal((await api(PATH, { token: parent.token })).status, 403);

    assert.equal((await api(PATH, { token: teacher.token })).status, 403);
  });

  it("allows a platform admin to read statistics", async () => {
    const stats = await getStats();

    assert.equal(stats.statsVersion, "1.0");
    assert.equal(stats.from, "2026-02-01");
    assert.equal(stats.to, "2026-02-03");
    assert.equal(stats.minGroupSize, 5);
    assert.equal(stats.ayat.total.attempts, 7);
  });

  it("refuses invalid dates and unknown query fields", async () => {
    const invalidQueries = [
      "from=yesterday",
      "from=2026-02-31",
      "to=2026-02-31",
      "from=2026-02-03&to=2026-02-01",
      "from=2026-01-01&to=2026-04-01",
      "unknown=1",
    ];

    for (const query of invalidQueries) {
      const res = await api(`${PATH}?${query}`, {
        token: admin.token,
      });

      assert.equal(res.status, 400, `${query} should be refused`);
    }
  });

  it("defaults to seven UTC days including today", async () => {
    const res = await api(PATH, {
      token: admin.token,
    });

    assert.equal(res.status, 200);
    assert.equal(res.json.days.length, 7);

    assert.equal(res.json.to, new Date().toISOString().slice(0, 10));
  });

  it("accepts a window of exactly 90 days", async () => {
    const res = await api(`${PATH}?from=2026-01-01&to=2026-03-31`, { token: admin.token });

    assert.equal(res.status, 200);
    assert.equal(res.json.days.length, 90);
  });

  it("hides rates and latency for groups under five attempts", async () => {
    const stats = await getStats();

    const intermediate = stats.ayat.byLevel.find((group) => group.level === "intermediate");

    assert.equal(intermediate.attempts, 2);

    assert.deepEqual(intermediate.decisions, {
      accepted: 1,
      error: 0,
      uncertain: 1,
    });

    assert.deepEqual(intermediate.decisionRates, {
      accepted: null,
      error: null,
      uncertain: null,
    });

    assert.equal(intermediate.fallbackRate, null);
    assert.equal(intermediate.latencyMs, null);

    assert.equal(stats.words.total.attempts, 2);
    assert.equal(stats.words.total.latencyMs, null);
    assert.equal(stats.words.total.fallbackRate, null);
  });

  it("calculates visible rates and nearest-rank latency correctly", async () => {
    const stats = await getStats();

    const beginner = stats.ayat.byLevel.find((group) => group.level === "beginner");

    assert.equal(beginner.attempts, 5);

    assert.deepEqual(beginner.decisionRates, {
      accepted: 0.6,
      error: 0.2,
      uncertain: 0.2,
    });

    assert.equal(beginner.fallbacks, 1);
    assert.equal(beginner.fallbacksByFailure.timeout, 1);
    assert.equal(beginner.fallbackRate, 0.2);

    assert.deepEqual(beginner.latencyMs, {
      p50: 300,
      p95: 500,
      max: 500,
    });
  });

  it("ensures every breakdown adds up to its total", async () => {
    const stats = await getStats();

    function checkBreakdown(groups, total) {
      assert.equal(
        groups.reduce((sum, group) => sum + group.attempts, 0),
        total.attempts,
      );

      assert.equal(
        groups.reduce((sum, group) => sum + group.fallbacks, 0),
        total.fallbacks,
      );

      for (const decision of ["accepted", "error", "uncertain"]) {
        assert.equal(
          groups.reduce((sum, group) => sum + group.decisions[decision], 0),
          total.decisions[decision],
        );
      }

      for (const failure of Object.keys(total.fallbacksByFailure)) {
        assert.equal(
          groups.reduce((sum, group) => sum + group.fallbacksByFailure[failure], 0),
          total.fallbacksByFailure[failure],
        );
      }
    }

    checkBreakdown(stats.ayat.byLevel, stats.ayat.total);
    checkBreakdown(stats.ayat.byAgeBand, stats.ayat.total);
    checkBreakdown(stats.ayat.byModel, stats.ayat.total);

    checkBreakdown(stats.words.byAgeBand, stats.words.total);
    checkBreakdown(stats.words.byModel, stats.words.total);
  });

  it("includes a row for every day, including empty days", async () => {
    const stats = await getStats();

    assert.deepEqual(
      stats.days.map((day) => day.date),
      ["2026-02-01", "2026-02-02", "2026-02-03"],
    );

    assert.deepEqual(stats.days[0], {
      date: "2026-02-01",
      ayatAttempts: 7,
      ayatUncertain: 2,
      wordAttempts: 2,
      wordUncertain: 1,
      fallbacks: 1,
      escalationsOpened: 2,
    });

    for (const day of stats.days.slice(1)) {
      assert.deepEqual(day, {
        date: day.date,
        ayatAttempts: 0,
        ayatUncertain: 0,
        wordAttempts: 0,
        wordUncertain: 0,
        fallbacks: 0,
        escalationsOpened: 0,
      });
    }
  });

  it("counts only Arabic words attempts with a result", async () => {
    const stats = await getStats();

    assert.equal(stats.words.total.attempts, 2);

    assert.deepEqual(stats.words.total.decisions, {
      accepted: 1,
      error: 0,
      uncertain: 1,
    });
  });

  it("counts decided notes by decidedAt rather than createdAt, without unclear_audio notes", async () => {
    const stats = await getStats();

    assert.equal(stats.escalations.opened, 2);
    assert.equal(stats.escalations.decided, 1);
    assert.equal(stats.escalations.openNow, 1);
    assert.equal(stats.escalations.hoursToDecision, null);

    assert.deepEqual(stats.escalations.openedBySource, {
      uncertain_ayah: 1,
      retry_limit: 0,
      incomplete_session: 0,
      review_sample: 1,
    });

    assert.deepEqual(stats.teacherAgreement.uncertainAyat, {
      decided: 1,
      correct: 1,
      needsPractice: 0,
      poorAudio: 0,
    });

    assert.equal(stats.teacherAgreement.reviewSample.decided, 0);

    assert.equal(stats.teacherAgreement.reviewSample.missedErrorRate, null);
  });
});
