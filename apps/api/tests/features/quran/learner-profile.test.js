// The learner profile (BE-03): built from the child's attempts, through real uploads with a fake AI.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { connectTestDb, clearTestDb, disconnectTestDb } from "../../helpers/db.js";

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
const { default: LearnerProfile } =
  await import("../../../src/features/progress/models/LearnerProfile.js");
const { buildProfile, rebuildLearnerProfile, REPEATED_AFTER } =
  await import("../../../src/features/progress/services/learnerProfile.js");

let server;
let baseUrl;
let nextResult;
let counter = 0;

const finding = (wordIndex, code = "ERR_MEM_OMISSION", category = "memorization") => ({
  wordIndex,
  category,
  code,
  confidence: 0.9,
  wordStartMs: 0,
  wordEndMs: 500,
  messageKey: "FEEDBACK_WORD_MISSED",
});
const result = (decision, findings = []) => ({
  model: "combined",
  modelVersion: "test",
  decision,
  quality: "ok",
  findings,
  processingMs: 900,
});

const fakeAiClient = {
  async analyzeRecitation(request) {
    return {
      kind: "result",
      result: { ...structuredClone(nextResult), attemptId: request.attemptId },
    };
  },
};

async function makeFamily() {
  counter += 1;
  const parent = await User.create({
    email: `p${counter}@test.dev`,
    passwordHash: "not-used",
    role: "parent",
    emailVerifiedAt: new Date(),
  });
  const family = await Family.create({ name: "Family", parentId: parent._id });
  const child = await Child.create({
    name: "Child",
    dateOfBirth: new Date(Date.UTC(new Date().getUTCFullYear() - 8, 0, 1)),
    familyId: family._id,
    status: "active",
  });
  await ConsentRecord.create({
    guardianId: parent._id,
    childId: child._id,
    familyId: family._id,
    status: "granted",
    policyVersion: "test",
    method: "web_form",
  });
  return { token: signToken(parent), child };
}

async function recite(
  { token, child },
  surah,
  ayah,
  aiResult,
  clientAttemptId = `rec-${++counter}`,
) {
  nextResult = aiResult;
  const form = new FormData();
  for (const [name, value] of Object.entries({
    clientAttemptId,
    surah: String(surah),
    ayah: String(ayah),
    level: "beginner",
  })) {
    form.set(name, value);
  }
  form.set("audio", new Blob([Buffer.from("audio")], { type: "audio/webm" }), "r.webm");
  const res = await fetch(`${baseUrl}/api/v1/children/${child._id}/recitation-attempts`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });
  assert.ok([200, 201].includes(res.status), `upload answered ${res.status}`);
}

const getProfile = async (token, childId) => {
  const res = await fetch(`${baseUrl}/api/v1/children/${childId}/profile`, {
    headers: { authorization: `Bearer ${token}` },
  });
  return { status: res.status, json: await res.json() };
};

describe("the learner profile (BE-03)", () => {
  before(async () => {
    await connectTestDb();
    await QuranAttempt.init();
    await LearnerProfile.init();
    app.locals.aiClient = fakeAiClient;
    server = app.listen(0);
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => {
    server.close();
    await disconnectTestDb();
  });
  beforeEach(clearTestDb);

  it("updates from each saved attempt: last ayah, results per ayah, repeated mistakes", async () => {
    const owner = await makeFamily();
    await recite(owner, 1, 1, result("accepted"));
    await recite(owner, 1, 2, result("error", [finding(3)]));
    await recite(owner, 1, 2, result("error", [finding(3), finding(4, "ERR_MEM_SUBSTITUTION")]));
    await recite(owner, 1, 2, result("uncertain", [finding(3)]));

    const { status, json } = await getProfile(owner.token, owner.child._id);
    assert.equal(status, 200);
    const { profile } = json;

    assert.equal(profile.attemptCount, 4);
    assert.deepEqual(
      {
        surah: profile.lastAyah.surah,
        ayah: profile.lastAyah.ayah,
        decision: profile.lastAyah.decision,
      },
      { surah: 1, ayah: 2, decision: "uncertain" },
    );
    assert.deepEqual(
      profile.ayat.map(({ surah, ayah, tries, accepted, errors, uncertain, lastDecision }) => ({
        surah,
        ayah,
        tries,
        accepted,
        errors,
        uncertain,
        lastDecision,
      })),
      [
        {
          surah: 1,
          ayah: 1,
          tries: 1,
          accepted: 1,
          errors: 0,
          uncertain: 0,
          lastDecision: "accepted",
        },
        {
          surah: 1,
          ayah: 2,
          tries: 3,
          accepted: 0,
          errors: 2,
          uncertain: 1,
          lastDecision: "uncertain",
        },
      ],
    );
    // Word 3 was wrong twice ("uncertain" does not count), word 4 only once
    assert.deepEqual(
      profile.repeatedErrors.map(({ surah, ayah, wordIndex, code, count }) => ({
        surah,
        ayah,
        wordIndex,
        code,
        count,
      })),
      [{ surah: 1, ayah: 2, wordIndex: 3, code: "ERR_MEM_OMISSION", count: 2 }],
    );
  });

  it("counts a repeated upload of the same recording once", async () => {
    const owner = await makeFamily();
    await recite(owner, 1, 1, result("error", [finding(1)]), "same");
    await recite(owner, 1, 1, result("error", [finding(1)]), "same");

    const { profile } = (await getProfile(owner.token, owner.child._id)).json;
    assert.equal(profile.attemptCount, 1);
    assert.equal(profile.repeatedErrors.length, 0);
  });

  it("keeps the levels of the child, and follows a change by the parent", async () => {
    const owner = await makeFamily();
    await Child.updateOne({ _id: owner.child._id }, { quranLevel: 2 });
    assert.deepEqual((await getProfile(owner.token, owner.child._id)).json.profile.levels, {
      quran: 2,
      arabic: null,
    });

    const res = await fetch(`${baseUrl}/api/v1/children/${owner.child._id}`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${owner.token}`, "content-type": "application/json" },
      body: JSON.stringify({ arabicLevel: 4 }),
    });
    assert.equal(res.status, 200);
    assert.deepEqual((await getProfile(owner.token, owner.child._id)).json.profile.levels, {
      quran: 2,
      arabic: 4,
    });
  });

  it("is made on first read for a child with no attempts", async () => {
    const owner = await makeFamily();
    const { status, json } = await getProfile(owner.token, owner.child._id);

    assert.equal(status, 200);
    assert.equal(json.profile.attemptCount, 0);
    assert.equal(json.profile.lastAyah, null);
    assert.equal(await LearnerProfile.countDocuments({ childId: owner.child._id }), 1);
  });

  it("is never replaced by an update built from fewer attempts", async () => {
    const owner = await makeFamily();
    await recite(owner, 1, 1, result("accepted"));
    await recite(owner, 1, 2, result("accepted"));
    // A slow update that only saw one attempt arrives late
    await LearnerProfile.updateOne(
      { childId: owner.child._id, attemptCount: { $lte: 1 } },
      { $set: { attemptCount: 1 } },
    );
    assert.equal((await LearnerProfile.findOne({ childId: owner.child._id })).attemptCount, 2);

    // Rebuilding several times at once gives one profile with every attempt
    await Promise.all([1, 2, 3].map(() => rebuildLearnerProfile(owner.child._id)));
    assert.equal(await LearnerProfile.countDocuments({ childId: owner.child._id }), 1);
    assert.equal((await LearnerProfile.findOne({ childId: owner.child._id })).attemptCount, 2);
  });

  it("a profile problem never loses the attempt", async (t) => {
    const owner = await makeFamily();
    t.mock.method(LearnerProfile, "findOneAndUpdate", async () => {
      throw new Error("database down");
    });
    t.mock.method(console, "error", () => {});

    await recite(owner, 1, 1, result("accepted"));
    assert.equal(await QuranAttempt.countDocuments({ childId: owner.child._id }), 1);
  });

  it("another family cannot read it", async () => {
    const owner = await makeFamily();
    const other = await makeFamily();
    assert.equal((await getProfile(other.token, owner.child._id)).status, 404);
  });

  describe("building it", () => {
    const at = (n) => new Date(Date.UTC(2026, 10, 1, 0, n));
    const attempt = (surah, ayah, decision, findings, n) => ({
      surah,
      ayah,
      createdAt: at(n),
      result: { decision, findings },
    });

    it("counts a mistake once per attempt, and ignores technical findings", () => {
      const profile = buildProfile([
        attempt(
          1,
          1,
          "error",
          [finding(2), finding(2), finding(5, "ERR_TECH_MODELS_DISAGREE", "technical")],
          1,
        ),
        attempt(1, 1, "error", [finding(5, "ERR_TECH_MODELS_DISAGREE", "technical")], 2),
      ]);
      assert.deepEqual(profile.repeatedErrors, []);
    });

    it(`calls a mistake repeated from its ${REPEATED_AFTER}nd time, most frequent first`, () => {
      const profile = buildProfile([
        attempt(1, 1, "error", [finding(2)], 1),
        attempt(1, 3, "error", [finding(1)], 2),
        attempt(1, 3, "error", [finding(1)], 3),
        attempt(1, 3, "error", [finding(1)], 4),
        attempt(1, 1, "error", [finding(2)], 5),
      ]);
      assert.deepEqual(
        profile.repeatedErrors.map((m) => [m.surah, m.ayah, m.wordIndex, m.count]),
        [
          [1, 3, 1, 3],
          [1, 1, 2, 2],
        ],
      );
      assert.deepEqual(profile.repeatedErrors[1].lastAt, at(5));
    });

    it("has nothing for a child with no attempts", () => {
      assert.deepEqual(buildProfile([]), {
        levels: { quran: null, arabic: null },
        lastAyah: null,
        ayat: [],
        repeatedErrors: [],
        attemptCount: 0,
      });
    });

    it("stores no audio, names or free text", () => {
      const profile = buildProfile([attempt(1, 1, "error", [finding(2), finding(2)], 1)]);
      const keys = JSON.stringify(profile)
        .match(/"(\w+)":/g)
        .map((k) => k.slice(1, -2));
      for (const key of keys) {
        assert.ok(
          [
            "levels",
            "quran",
            "arabic",
            "lastAyah",
            "surah",
            "ayah",
            "decision",
            "at",
            "ayat",
            "tries",
            "accepted",
            "errors",
            "uncertain",
            "lastDecision",
            "lastAt",
            "repeatedErrors",
            "attemptCount",
            "wordIndex",
            "code",
            "count",
          ].includes(key),
          key,
        );
      }
    });
  });
});
