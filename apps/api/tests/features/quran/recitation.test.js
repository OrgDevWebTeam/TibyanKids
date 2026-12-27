// POST /api/v1/children/:id/recitation-attempts with a fake AI client and an in-memory database.
// Owner: Qussai.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import mongoose from "mongoose";
import { connectTestDb, clearTestDb, disconnectTestDb } from "../../helpers/db.js";

// src/shared/settings/env.js checks these when the app is imported. Test values only; the JWT secret is
// random on every run, so no secret is written in this file.
process.env.NODE_ENV ??= "development";
process.env.DATABASE ??= "mongodb://test:<PASSWORD>@127.0.0.1:1/test";
process.env.DATABASE_PASSWORD ??= "test";
process.env.JWT_SECRET ??= randomBytes(32).toString("hex");

const { default: app } = await import("../../../src/app.js");
const { signToken } = await import("../../../src/shared/security/token.js");
const { default: User } = await import("../../../src/features/accounts/models/User.js");
const { default: Family } = await import("../../../src/features/accounts/models/Family.js");
const { default: Child } = await import("../../../src/features/children/models/Child.js");
const { default: ConsentRecord } =
  await import("../../../src/features/accounts/models/ConsentRecord.js");
const { default: QuranAttempt } =
  await import("../../../src/features/quran/models/QuranAttempt.js");
const { default: QuranSession } =
  await import("../../../src/features/quran/models/QuranSession.js");
const { BUNDLED_AYAT } = await import("../../../src/features/quran/services/referenceAyat.js");

let server;
let baseUrl;
let aiCalls;

// The fake AI client answers with this outcome; the attemptId is filled in from the request
let nextOutcome;

function aiResult(overrides = {}) {
  return {
    model: "combined",
    modelVersion: "test",
    decision: "accepted",
    quality: "ok",
    findings: [],
    processingMs: 900,
    ...overrides,
  };
}

const fakeAiClient = {
  async analyzeRecitation(request) {
    aiCalls.push(request);
    const outcome = structuredClone(nextOutcome);
    if (outcome.result) outcome.result.attemptId = request.attemptId;
    return outcome;
  },
};

async function makeParent(email) {
  const parent = await User.create({
    email,
    passwordHash: "not-used",
    role: "parent",
    emailVerifiedAt: new Date(),
  });
  const family = await Family.create({ name: `${email} family`, parentId: parent._id });
  return { token: signToken(parent), parent, family };
}

async function makeChild({ family, parent }, { consent = true } = {}) {
  const child = await Child.create({
    name: "Child",
    dateOfBirth: new Date(Date.UTC(new Date().getUTCFullYear() - 8, 0, 1)),
    familyId: family._id,
    status: "active",
  });
  if (consent) {
    await ConsentRecord.create({
      guardianId: parent._id,
      childId: child._id,
      familyId: family._id,
      status: "granted",
      policyVersion: "test",
      method: "web_form",
    });
  }
  return child;
}

/** A running Quran session of Al-Fatiha for the child, on ayah 1. */
function runningSession(child) {
  const startedAt = new Date();
  return QuranSession.create({
    familyId: child.familyId,
    childId: child._id,
    surah: 1,
    currentAyah: 1,
    startedAt,
    deadlineAt: new Date(startedAt.getTime() + 10 * 60 * 1000),
  });
}

function upload(token, childId, fields = {}, audio = Buffer.from("fake audio")) {
  const form = new FormData();
  const values = { clientAttemptId: "rec-1", surah: "1", ayah: "1", level: "beginner", ...fields };
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  if (audio) form.set("audio", new Blob([audio], { type: "audio/webm" }), "recording.webm");
  return fetch(`${baseUrl}/api/v1/children/${childId}/recitation-attempts`, {
    method: "POST",
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: form,
  });
}

describe("recitation attempts", () => {
  before(async () => {
    await connectTestDb();
    await QuranAttempt.init(); // the unique index (VAL-010) must exist before the tests
    app.locals.aiClient = fakeAiClient;
    server = app.listen(0);
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => {
    server.close();
    await disconnectTestDb();
  });
  beforeEach(async () => {
    await clearTestDb();
    aiCalls = [];
    nextOutcome = { kind: "result", result: aiResult() };
  });

  it("knows the same 25 prototype ayat as the reference text", () => {
    const url = new URL(
      "../../../../../packages/contracts/data/reference_quran_text.json",
      import.meta.url,
    );
    const surahs = JSON.parse(readFileSync(url, "utf-8"));
    const counts = Object.fromEntries(surahs.map((s) => [s.surah_id, s.ayahs.length]));
    assert.deepEqual(counts, { ...BUNDLED_AYAT });
  });

  it("saves the AI result and returns it, with the word segment to replay", async () => {
    const owner = await makeParent("a@test.dev");
    const child = await makeChild(owner);
    const finding = {
      wordIndex: 2,
      category: "memorization",
      code: "ERR_MEM_OMISSION",
      confidence: 0.91,
      wordStartMs: 520,
      wordEndMs: 1240,
      messageKey: "FEEDBACK_WORD_MISSED",
    };
    nextOutcome = { kind: "result", result: aiResult({ decision: "error", findings: [finding] }) };

    const response = await upload(owner.token, child._id);
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(body.attempt.result.decision, "error");
    assert.deepEqual(body.attempt.result.findings, [finding]);
    // The AI service saw the attempt's own id, nothing about the child or family
    assert.equal(aiCalls[0].attemptId, body.attempt._id);
    assert.deepEqual(Object.keys(aiCalls[0]).sort(), [
      "attemptId",
      "audio",
      "ayah",
      "level",
      "surah",
    ]);
    assert.equal(await QuranAttempt.countDocuments(), 1);
  });

  it("returns the saved attempt for the same recording, without a second analysis", async () => {
    const owner = await makeParent("a@test.dev");
    const child = await makeChild(owner);

    const first = await (await upload(owner.token, child._id)).json();
    const again = await upload(owner.token, child._id);

    assert.equal(again.status, 200);
    assert.equal((await again.json()).attempt._id, first.attempt._id);
    assert.equal(aiCalls.length, 1);
    assert.equal(await QuranAttempt.countDocuments(), 1);
  });

  it("two uploads of the same recording at the same moment save one attempt", async () => {
    const owner = await makeParent("a@test.dev");
    const child = await makeChild(owner);

    const both = await Promise.all([
      upload(owner.token, child._id),
      upload(owner.token, child._id),
    ]);

    assert.ok(both.every((res) => [200, 201].includes(res.status)));
    const ids = await Promise.all(both.map(async (res) => (await res.json()).attempt._id));
    assert.equal(ids[0], ids[1]);
    assert.equal(await QuranAttempt.countDocuments(), 1);
  });

  it("refuses a clientAttemptId already used for another ayah", async () => {
    const owner = await makeParent("a@test.dev");
    const child = await makeChild(owner);

    await upload(owner.token, child._id, { ayah: "1" });
    const reused = await upload(owner.token, child._id, { ayah: "2" });

    assert.equal(reused.status, 409);
    assert.equal(aiCalls.length, 1);
    assert.equal(await QuranAttempt.countDocuments(), 1);
  });

  it("saves an uncertain attempt when the AI service fails, so the child goes on", async () => {
    const owner = await makeParent("a@test.dev");
    const child = await makeChild(owner);
    nextOutcome = {
      kind: "fallback",
      failure: "timeout",
      result: aiResult({ model: "none", modelVersion: "none", decision: "uncertain" }),
    };

    const response = await upload(owner.token, child._id);
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(body.attempt.result.decision, "uncertain");
    assert.equal(body.attempt.aiFailure, "timeout");
  });

  it("asks to record again after a quality-gate rejection and saves nothing", async () => {
    const owner = await makeParent("a@test.dev");
    const child = await makeChild(owner);
    nextOutcome = {
      kind: "result",
      result: aiResult({ decision: "uncertain", quality: "too_noisy" }),
    };

    const response = await upload(owner.token, child._id);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "record_again", reason: "too_noisy" });
    assert.equal(await QuranAttempt.countDocuments(), 0);
  });

  it("asks to record again when the audio cannot be read and saves nothing", async () => {
    const owner = await makeParent("a@test.dev");
    const child = await makeChild(owner);
    nextOutcome = { kind: "record_again", code: "DECODE_FAILED" };

    const response = await upload(owner.token, child._id);

    assert.equal(response.status, 422);
    assert.deepEqual(await response.json(), { status: "record_again", reason: "DECODE_FAILED" });
    assert.equal(await QuranAttempt.countDocuments(), 0);
  });

  it("counts an unclear recording in the running session it names", async () => {
    const owner = await makeParent("a@test.dev");
    const child = await makeChild(owner);
    const session = await runningSession(child);
    nextOutcome = { kind: "result", result: aiResult({ quality: "too_quiet" }) };

    const response = await upload(owner.token, child._id, { sessionId: String(session._id) });

    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.status, "record_again");
    assert.equal(body.session.currentAyah, 1);
    assert.deepEqual(
      body.session.unclearTries.map(({ ayah, reason }) => ({ ayah, reason })),
      [{ ayah: 1, reason: "too_quiet" }],
    );
    assert.equal(await QuranAttempt.countDocuments(), 0);
  });

  it("moves the session on after the third unclear try, and sends the ayah to the teacher", async () => {
    const owner = await makeParent("a@test.dev");
    const child = await makeChild(owner);
    const sessionId = String((await runningSession(child))._id);
    nextOutcome = { kind: "result", result: aiResult({ quality: "too_noisy" }) };
    await upload(owner.token, child._id, { sessionId, clientAttemptId: "u1" });
    await upload(owner.token, child._id, { sessionId, clientAttemptId: "u2" });
    nextOutcome = { kind: "record_again", code: "DECODE_FAILED" };

    const response = await upload(owner.token, child._id, { sessionId, clientAttemptId: "u3" });

    assert.equal(response.status, 422);
    const { session } = await response.json();
    assert.equal(session.currentAyah, 2);
    assert.deepEqual(session.forTeacher, [1]);
    assert.equal(session.unclearTries.length, 3);
  });

  it("gives the surah's XP when the last try of its last ayah is unclear", async () => {
    const owner = await makeParent("a@test.dev");
    const child = await makeChild(owner);
    const session = await runningSession(child);
    const sessionId = String(session._id);
    await QuranSession.updateOne({ _id: session._id }, { $set: { currentAyah: 7 } });
    nextOutcome = { kind: "result", result: aiResult({ quality: "too_quiet" }) };
    const last = (clientAttemptId) =>
      upload(owner.token, child._id, { sessionId, clientAttemptId, ayah: "7" });

    assert.equal("reward" in (await (await last("u1")).json()), false);
    await last("u2");
    const body = await (await last("u3")).json();

    assert.equal(body.session.status, "completed");
    assert.equal(body.reward.xp, 20);
  });

  it("counts the same unclear recording once, and none for another ayah", async () => {
    const owner = await makeParent("a@test.dev");
    const child = await makeChild(owner);
    const sessionId = String((await runningSession(child))._id);
    nextOutcome = { kind: "result", result: aiResult({ quality: "too_short" }) };

    await upload(owner.token, child._id, { sessionId });
    const again = await (await upload(owner.token, child._id, { sessionId })).json();
    const other = await (
      await upload(owner.token, child._id, { sessionId, clientAttemptId: "rec-2", ayah: "2" })
    ).json();

    assert.equal(again.session, undefined);
    assert.equal(other.session, undefined);
    assert.equal(other.status, "record_again");
    assert.equal((await QuranSession.findById(sessionId)).unclearTries.length, 1);
  });

  it("does not let a parent upload for another family's child", async () => {
    const owner = await makeParent("a@test.dev");
    const other = await makeParent("b@test.dev");
    const child = await makeChild(owner);

    const response = await upload(other.token, child._id);

    assert.equal(response.status, 404);
    assert.equal(aiCalls.length, 0);
  });

  it("refuses audio for a child without active consent", async () => {
    const owner = await makeParent("a@test.dev");
    const child = await makeChild(owner, { consent: false });

    const response = await upload(owner.token, child._id);

    assert.equal(response.status, 403);
    assert.equal(aiCalls.length, 0);
  });

  it("rejects an ayah outside the prototype before calling the AI service", async () => {
    const owner = await makeParent("a@test.dev");
    const child = await makeChild(owner);

    const response = await upload(owner.token, child._id, { surah: "2", ayah: "255" });

    assert.equal(response.status, 400);
    assert.equal(aiCalls.length, 0);
  });

  it("rejects a request without audio or with a wrong level", async () => {
    const owner = await makeParent("a@test.dev");
    const child = await makeChild(owner);

    assert.equal((await upload(owner.token, child._id, {}, null)).status, 400);
    assert.equal((await upload(owner.token, child._id, { level: "expert" })).status, 400);
    assert.equal(aiCalls.length, 0);
  });

  it("rejects audio over 5 MB", async () => {
    const owner = await makeParent("a@test.dev");
    const child = await makeChild(owner);

    const response = await upload(owner.token, child._id, {}, Buffer.alloc(5 * 1024 * 1024 + 1));

    assert.equal(response.status, 413);
    assert.equal(aiCalls.length, 0);
  });

  it("needs a logged-in parent", async () => {
    const response = await upload(null, new mongoose.Types.ObjectId());
    assert.equal(response.status, 401);
  });
});
