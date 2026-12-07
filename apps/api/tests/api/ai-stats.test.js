// GET /admin/ai-stats (AI-06, docs/contracts/ai-stats.md). The records are written straight to the
// database, on fixed days, so every number can be worked out by hand.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { aiStatsSchema } from "@tibyan/contracts";
import {
  startTestApp,
  stopTestApp,
  api,
  apiRaw,
  registerParent,
  makeStaff,
} from "../helpers/api.js";
import ArabicAttempt from "../../src/Models/ArabicAttempt.js";
import Child from "../../src/Models/Child.js";
import QuranAttempt from "../../src/Models/QuranAttempt.js";
import TeacherNote from "../../src/Models/TeacherNote.js";

const id = () => new mongoose.Types.ObjectId();
const at = (day, time = "12:00:00") => new Date(`${day}T${time}Z`);
const DAY = "2026-11-10";
const WINDOW = "from=2026-11-09&to=2026-11-11";

describe("AI statistics for the admin (AI-06)", () => {
  let admin;
  let ten; // 10 years old in November 2026
  let turning15; // 14 on DAY, 15 today
  let tooOld; // already 15 on DAY

  before(async () => {
    await startTestApp();
    admin = await makeStaff("platform_admin");
  });
  after(stopTestApp);

  beforeEach(async () => {
    await Promise.all([
      QuranAttempt.collection.deleteMany({}),
      ArabicAttempt.collection.deleteMany({}),
      TeacherNote.collection.deleteMany({}),
    ]);
    const familyId = id();
    const child = (dob) => ({ _id: id(), familyId, name: "Child", dateOfBirth: new Date(dob) });
    [ten, turning15, tooOld] = [
      child("2016-05-01T00:00:00Z"),
      child("2011-12-01T00:00:00Z"),
      child("2011-01-01T00:00:00Z"),
    ];
    await Child.collection.insertMany([ten, turning15, tooOld]);
  });

  const stats = (query = WINDOW, token = admin.token) =>
    api(`/admin/ai-stats${query ? `?${query}` : ""}`, { token });

  const attempt = (
    owner,
    {
      day = DAY,
      decision = "accepted",
      ms = 100,
      level = "beginner",
      model = "whisper-quran",
      version = "1",
      failure = null,
    } = {},
  ) => ({
    childId: owner._id,
    familyId: owner.familyId,
    clientAttemptId: randomUUID(),
    level,
    createdAt: at(day),
    result: { model, modelVersion: version, decision, processingMs: ms, findings: [] },
    aiFailure: failure,
  });
  const word = (owner, fields = {}) => ({ ...attempt(owner, fields), stage: "words" });
  const note = (source, { opened = at(DAY), decided = null, decision = null } = {}) => ({
    childId: ten._id,
    familyId: ten.familyId,
    sessionId: id(),
    source,
    status: decided ? "closed" : "open",
    decision,
    createdAt: opened,
    decidedAt: decided,
  });

  async function seedAyat() {
    await QuranAttempt.collection.insertMany([
      attempt(ten, { ms: 100 }),
      attempt(ten, { ms: 200 }),
      attempt(ten, { ms: 300, level: "intermediate" }),
      attempt(ten, { ms: 400, decision: "error", level: "intermediate" }),
      attempt(ten, { ms: 500, decision: "uncertain" }),
      // The AI service timed out: the API saved its fallback result
      attempt(ten, {
        ms: 20000,
        decision: "uncertain",
        model: "none",
        version: "none",
        failure: "timeout",
      }),
      attempt(turning15),
      attempt(tooOld),
      // Outside the window
      attempt(ten, { day: "2026-11-08" }),
      attempt(ten, { day: "2026-11-12" }),
    ]);
  }

  it("is for the platform admin only", async () => {
    for (const role of ["teacher", "content_admin", "reviewer"]) {
      const staff = await makeStaff(role);
      assert.equal((await stats(WINDOW, staff.token)).status, 403, role);
    }
    const parent = await registerParent();
    assert.equal((await stats(WINDOW, parent.token)).status, 403);
    assert.equal((await api(`/admin/ai-stats?${WINDOW}`)).status, 401);
  });

  it("refuses a wrong window or an unknown field", async () => {
    for (const query of [
      "from=2026-11-1&to=2026-11-11",
      "from=2026-11-12&to=2026-11-11",
      "from=2026-02-31&to=2026-03-02",
      "from=2026-01-01&to=2026-12-01",
      "from[$gt]=2026-11-01",
      "childId=abc",
    ]) {
      assert.equal((await stats(query)).status, 400, query);
    }
  });

  it("covers the last 7 days by default, every day listed even without records", async () => {
    const res = await stats("");
    assert.equal(res.status, 200);
    assert.equal(res.json.days.length, 7);
    assert.equal(res.json.to, new Date().toISOString().slice(0, 10));
    assert.ok(res.json.days.every((d) => d.ayatAttempts === 0));
    const raw = await apiRaw("/admin/ai-stats", { token: admin.token });
    assert.equal(raw.headers.get("cache-control"), "no-store");
  });

  it("counts the ayat of the window, with rates, latency and fallbacks", async () => {
    await seedAyat();
    const res = await stats();
    assert.equal(res.status, 200);
    aiStatsSchema.parse(res.json);
    const { total } = res.json.ayat;

    assert.equal(total.attempts, 8);
    assert.deepEqual(total.decisions, { accepted: 5, error: 1, uncertain: 2 });
    assert.deepEqual(total.decisionRates, { accepted: 0.625, error: 0.125, uncertain: 0.25 });
    assert.equal(total.fallbacks, 1);
    assert.equal(total.fallbacksByFailure.timeout, 1);
    assert.equal(total.fallbackRate, 0.125);
    // 100 100 100 200 300 400 500 20000: p50 is rank 4, p95 rank 8
    assert.deepEqual(total.latencyMs, { p50: 200, p95: 20000, max: 20000 });
  });

  it("splits the ayat by level, age band on the day and model, hiding small groups", async () => {
    await seedAyat();
    const { ayat } = (await stats()).json;

    assert.deepEqual(
      ayat.byLevel.map((g) => [g.level, g.attempts]),
      [
        ["beginner", 6],
        ["intermediate", 2],
        ["advanced", 0],
      ],
    );
    const intermediate = ayat.byLevel[1];
    assert.equal(intermediate.decisions.error, 1);
    assert.equal(intermediate.decisionRates.error, null);
    assert.equal(intermediate.latencyMs, null);

    // 14 on the day counts as 12-14 although 15 today; already 15 on the day is in no band
    assert.deepEqual(
      ayat.byAgeBand.map((g) => [g.ageBand, g.attempts]),
      [
        ["6-8", 0],
        ["9-11", 6],
        ["12-14", 1],
      ],
    );

    assert.deepEqual(
      ayat.byModel.map((g) => [g.model, g.modelVersion, g.attempts]),
      [
        ["whisper-quran", "1", 7],
        ["none", "none", 1],
      ],
    );
    const sum = (groups) => groups.reduce((n, g) => n + g.attempts, 0);
    assert.equal(sum(ayat.byLevel), ayat.total.attempts);
    assert.equal(sum(ayat.byModel), ayat.total.attempts);
  });

  it("counts only the words read aloud, never letters or meanings", async () => {
    await ArabicAttempt.collection.insertMany([
      word(ten, { decision: "uncertain" }),
      word(ten, { failure: "unreachable", decision: "uncertain", model: "none", version: "none" }),
      word(ten),
      { ...word(ten), stage: "letters", result: null },
      { ...word(ten), stage: "meanings", result: null },
    ]);
    const { words, days } = (await stats()).json;

    assert.equal(words.total.attempts, 3);
    assert.deepEqual(words.total.decisions, { accepted: 1, error: 0, uncertain: 2 });
    assert.equal(words.total.fallbacksByFailure.unreachable, 1);
    assert.equal(words.total.latencyMs, null);
    assert.equal(words.byAgeBand[1].attempts, 3);

    const day = days.find((d) => d.date === DAY);
    assert.deepEqual([day.wordAttempts, day.wordUncertain, day.fallbacks], [3, 2, 1]);
  });

  it("counts the notes sent to teachers, and what teachers decided", async () => {
    const decidedAt = (hours) => new Date(at(DAY).getTime() + hours * 60 * 60 * 1000);
    await TeacherNote.collection.insertMany([
      // Opened in the window, still open
      note("uncertain_ayah"),
      note("incomplete_session"),
      // Opened before the window, still open: in openNow only
      note("uncertain_ayah", { opened: at("2026-10-01") }),
      // Review sample decided in the window: 3 correct, 2 needs practice, 1 poor audio
      ...[
        ["correct", 1],
        ["correct", 2],
        ["correct", 3],
        ["needs_practice", 4],
        ["needs_practice", 5],
        ["poor_audio", 6],
      ].map(([decision, hours]) => note("review_sample", { decided: decidedAt(hours), decision })),
      // Opened before the window, decided in it
      note("uncertain_ayah", {
        opened: at("2026-11-01"),
        decided: at(DAY),
        decision: "correct",
      }),
    ]);
    const { escalations, teacherAgreement, days } = (await stats()).json;

    assert.equal(escalations.opened, 8);
    assert.deepEqual(escalations.openedBySource, {
      uncertain_ayah: 1,
      incomplete_session: 1,
      review_sample: 6,
    });
    assert.equal(escalations.decided, 7);
    assert.equal(escalations.openNow, 3);
    // 1 2 3 4 5 6 216 hours: p50 is rank 4, p95 rank 7
    assert.deepEqual(escalations.hoursToDecision, { p50: 4, p95: 216 });

    assert.deepEqual(teacherAgreement.uncertainAyat, {
      decided: 1,
      correct: 1,
      needsPractice: 0,
      poorAudio: 0,
    });
    assert.deepEqual(teacherAgreement.reviewSample, {
      decided: 6,
      correct: 3,
      needsPractice: 2,
      poorAudio: 1,
      // poor audio is left out: 2 / (3 + 2)
      missedErrorRate: 0.4,
    });
    assert.equal(days.find((d) => d.date === DAY).escalationsOpened, 8);
  });

  it("hides the missed-error rate under 5 judged ayat", async () => {
    await TeacherNote.collection.insertMany(
      ["correct", "correct", "needs_practice", "poor_audio", "poor_audio"].map((decision) =>
        note("review_sample", { decided: at(DAY), decision }),
      ),
    );
    const { teacherAgreement, escalations } = (await stats()).json;
    assert.equal(teacherAgreement.reviewSample.missedErrorRate, null);
    assert.notEqual(escalations.hoursToDecision, null);
  });

  it("lists every day of the window, and sends no id or text", async () => {
    await seedAyat();
    const res = await stats();
    assert.deepEqual(
      res.json.days.map((d) => [d.date, d.ayatAttempts, d.ayatUncertain, d.fallbacks]),
      [
        ["2026-11-09", 0, 0, 0],
        ["2026-11-10", 8, 2, 1],
        ["2026-11-11", 0, 0, 0],
      ],
    );
    const text = JSON.stringify(res.json);
    for (const value of [ten._id, ten.familyId, turning15._id, "childId", "familyId", "Child"]) {
      assert.equal(text.includes(String(value)), false, String(value));
    }
  });
});
