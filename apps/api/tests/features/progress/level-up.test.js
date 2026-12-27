import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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
import QuranSession from "../../../src/features/quran/models/QuranSession.js";
import ArabicAttempt from "../../../src/features/arabic/models/ArabicAttempt.js";
import { ARABIC } from "../../../src/features/arabic/services/arabicItems.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";

describe("Quran and Arabic level-up (BE-16)", () => {
  let admin;
  let teacher;
  let otherTeacher;
  let parent;
  let child;

  before(async () => {
    await startTestApp();
    admin = await makeStaff("platform_admin");
  });

  after(stopTestApp);

  beforeEach(async () => {
    teacher = await makeStaff("teacher");
    otherTeacher = await makeStaff("teacher");
    parent = await registerParent();

    const made = await createChild(parent.token);

    const consent = await api("/consents", {
      method: "POST",
      token: parent.token,
      body: {
        childId: made.id,
        status: "granted",
        policyVersion: "v1",
      },
    });

    assert.ok(consent.status < 300);

    child = await Child.findByIdAndUpdate(
      made.id,
      { $set: { quranLevel: 0 } },
      { returnDocument: "after" },
    );

    const assignment = await api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: {
        teacherId: teacher.id,
        childId: String(child._id),
      },
    });

    assert.ok(assignment.status < 300);
  });

  /** The prototype's surahs and their ayat: 25 in all. */
  const SURAHS = { 1: 7, 108: 3, 112: 4, 113: 5, 114: 6 };

  /** One session per surah, each ayah tried once with `decision`; an active one is on its last. */
  async function recite(
    surahs = SURAHS,
    {
      decision = "accepted",
      teacherDecision = null,
      level = "beginner",
      status = "completed",
    } = {},
  ) {
    const now = new Date();
    for (const [surah, count] of Object.entries(surahs)) {
      const tries = [];
      for (let ayah = 1; ayah <= count; ayah += 1) {
        const { insertedId } = await QuranAttempt.collection.insertOne({
          familyId: child.familyId,
          childId: child._id,
          clientAttemptId: randomUUID(),
          surah: Number(surah),
          ayah,
          level,
          result: { decision, findings: [] },
          teacherDecision,
          createdAt: now,
        });
        tries.push({ attemptId: insertedId, ayah, decision, at: now });
      }
      await QuranSession.collection.insertOne({
        familyId: child.familyId,
        childId: child._id,
        surah: Number(surah),
        status,
        currentAyah: count,
        startedAt: now,
        deadlineAt: new Date(now.getTime() + 600000),
        endedAt: now,
        resumedFrom: null,
        tries,
      });
    }
  }

  /** Readings of the Arabic items of a stage: `correct` and how many times each. */
  async function practise(stage, codes, { correct = true, times = 1 } = {}) {
    for (const itemCode of codes) {
      for (let i = 0; i < times; i += 1) {
        await ArabicAttempt.collection.insertOne({
          familyId: child.familyId,
          childId: child._id,
          stage,
          itemCode,
          clientAttemptId: randomUUID(),
          correct,
          createdAt: new Date(),
        });
      }
    }
  }

  const codesOf = (stage) => ARABIC[stage].map((item) => item.code);

  const eligibility = (who = teacher, track = "quran") =>
    api(`/teacher/children/${child._id}/level-up?track=${track}`, {
      token: who.token,
    });

  const confirm = (who = teacher, currentLevel = 0, track = undefined) =>
    api(`/teacher/children/${child._id}/level-up/confirm`, {
      method: "POST",
      token: who.token,
      body: { ...(track ? { track } : {}), currentLevel, confirm: true },
    });

  it("all 25 ayat accepted make the child eligible, but never promote automatically", async () => {
    await recite();

    const response = await eligibility();

    assert.equal(response.status, 200);
    assert.equal(response.json.eligibility.eligible, true);
    assert.equal(response.json.eligibility.finished, 25);
    assert.equal(response.json.eligibility.required, 25);
    assert.equal(response.json.eligibility.nextLevel, 2);

    const saved = await Child.findById(child._id);
    assert.equal(saved.quranLevel, 0);
  });

  it("refuses promotion before every ayah is finished", async () => {
    await recite({ 1: 7, 108: 3, 112: 4, 113: 5 });

    assert.equal((await eligibility()).json.eligibility.finished, 19);
    assert.equal((await confirm()).status, 409);
    assert.equal((await Child.findById(child._id)).quranLevel, 0);
  });

  it("counts the ayat passed to the teacher, unless the teacher marks them wrong", async () => {
    await recite({ 1: 7, 108: 3, 112: 4, 113: 5 });
    await recite({ 114: 6 }, { decision: "uncertain" });

    assert.equal((await eligibility()).json.eligibility.eligible, true);

    await QuranAttempt.updateMany(
      { childId: child._id, surah: 114, ayah: 1 },
      { $set: { teacherDecision: "error" } },
    );
    assert.equal((await eligibility()).json.eligibility.finished, 24);
  });

  it("an unsure ayah still being tried does not count", async () => {
    await recite({ 1: 7, 108: 3, 112: 4, 113: 5 });
    await recite({ 114: 1 }, { decision: "uncertain", status: "active" });

    assert.equal((await eligibility()).json.eligibility.finished, 19);
  });

  it("counts unsure results accepted by a teacher", async () => {
    await recite({ 1: 7, 108: 3, 112: 4, 113: 5 });
    await recite({ 114: 6 }, { decision: "uncertain", teacherDecision: "accepted" });

    assert.equal((await eligibility()).json.eligibility.eligible, true);
  });

  it("teacher errors and poor audio override AI acceptance", async () => {
    await recite({ 1: 7, 108: 3, 112: 4 });
    await recite({ 113: 5 }, { teacherDecision: "error" });
    await recite({ 114: 6 }, { teacherDecision: "poor_audio" });

    const response = await eligibility();

    assert.equal(response.status, 200);
    assert.equal(response.json.eligibility.finished, 14);
    assert.equal(response.json.eligibility.eligible, false);
  });

  it("counts only recitations at the child's checker level", async () => {
    await recite({ 1: 7, 108: 3, 112: 4, 113: 5 });
    await recite({ 114: 6 }, { level: "advanced" });

    const response = await eligibility();

    assert.equal(response.json.eligibility.finished, 19);
    assert.equal(response.json.eligibility.eligible, false);
  });

  it("allows the assigned teacher to confirm, moves up a checker level and audits it", async () => {
    await recite();

    const response = await confirm();

    assert.equal(response.status, 200);
    assert.equal(response.json.previousLevel, 0);
    assert.equal(response.json.quranLevel, 2);

    const saved = await Child.findById(child._id);

    assert.equal(saved.quranLevel, 2);
    assert.ok(saved.quranLevelConfirmedAt);
    assert.equal(String(saved.quranLevelConfirmedBy), String(teacher.id));

    const event = await AuditEvent.findOne({
      targetId: child._id,
      action: "child.quran_level_confirmed",
    });

    assert.ok(event);
    assert.equal(String(event.actorId), String(teacher.id));
  });

  it("refuses an unassigned teacher", async () => {
    await recite();

    assert.equal((await eligibility(otherTeacher)).status, 404);

    assert.equal((await confirm(otherTeacher)).status, 404);
  });

  it("refuses parent access", async () => {
    await recite();

    assert.equal((await confirm(parent)).status, 403);
  });

  it("rejects duplicate confirmation", async () => {
    await recite();

    assert.equal((await confirm()).status, 200);
    assert.equal((await confirm()).status, 409);

    assert.equal((await Child.findById(child._id)).quranLevel, 2);
  });

  it("does not reuse recitations after promotion", async () => {
    await recite();

    assert.equal((await confirm()).status, 200);

    const response = await eligibility();

    assert.equal(response.status, 200);
    assert.equal(response.json.eligibility.finished, 0);
    assert.equal(response.json.eligibility.eligible, false);
    assert.equal(response.json.eligibility.nextLevel, 4);

    assert.equal((await confirm(teacher, 2)).status, 409);
  });

  it("has no level-up after the advanced checker level", async () => {
    for (const quranLevel of [4, 5]) {
      await Child.updateOne({ _id: child._id }, { $set: { quranLevel } });

      const response = await eligibility();

      assert.equal(response.status, 200);
      assert.equal(response.json.eligibility.nextLevel, null);
      assert.equal(response.json.eligibility.eligible, false);
    }
  });

  it("Arabic: every letter traced makes the child eligible for words, and the teacher confirms", async () => {
    await Child.updateOne({ _id: child._id }, { $set: { arabicLevel: 0 } });
    await practise("letters", codesOf("letters").slice(1));

    let response = await eligibility(teacher, "arabic");
    assert.equal(response.status, 200);
    assert.equal(response.json.eligibility.stage, "letters");
    assert.equal(response.json.eligibility.finished, 27);
    assert.equal(response.json.eligibility.required, 28);
    assert.equal((await confirm(teacher, 0, "arabic")).status, 409);

    await practise("letters", codesOf("letters").slice(0, 1));
    response = await eligibility(teacher, "arabic");
    assert.equal(response.json.eligibility.eligible, true);
    assert.equal((await Child.findById(child._id)).arabicLevel, 0);

    const confirmed = await confirm(teacher, 0, "arabic");
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.json.arabicLevel, 2);

    const saved = await Child.findById(child._id);
    assert.equal(saved.arabicLevel, 2);
    assert.equal(saved.quranLevel, 0);
    assert.equal(String(saved.arabicLevelConfirmedBy), String(teacher.id));
    assert.ok(
      await AuditEvent.findOne({ targetId: child._id, action: "child.arabic_level_confirmed" }),
    );
    assert.equal((await eligibility(teacher, "arabic")).json.eligibility.stage, "words");
  });

  it("Arabic: a word is finished once read right or read three times", async () => {
    await Child.updateOne({ _id: child._id }, { $set: { arabicLevel: 2 } });
    const [last, ...rest] = codesOf("words");
    await practise("words", rest);
    await practise("words", [last], { correct: false, times: 2 });

    assert.equal((await eligibility(teacher, "arabic")).json.eligibility.finished, 19);

    await practise("words", [last], { correct: false });
    const response = await eligibility(teacher, "arabic");
    assert.equal(response.json.eligibility.eligible, true);
    assert.equal(response.json.eligibility.nextLevel, 4);
  });

  it("Arabic: no level-up after sentences, nor before placement", async () => {
    await Child.updateOne({ _id: child._id }, { $set: { arabicLevel: 4 } });
    assert.equal((await eligibility(teacher, "arabic")).json.eligibility.nextLevel, null);

    await Child.updateOne({ _id: child._id }, { $unset: { arabicLevel: 1 } });
    const response = await eligibility(teacher, "arabic");
    assert.equal(response.json.eligibility.stage, null);
    assert.equal(response.json.eligibility.eligible, false);
  });

  it("prevents parents from increasing the Quran level", async () => {
    const res = await api(`/children/${child._id}`, {
      method: "PATCH",
      token: parent.token,
      body: { quranLevel: 1 },
    });

    assert.equal(res.status, 409);
    assert.equal((await Child.findById(child._id)).quranLevel, 0);
  });

  it("allows parents to update the Arabic level", async () => {
    const res = await api(`/children/${child._id}`, {
      method: "PATCH",
      token: parent.token,
      body: { arabicLevel: 2 },
    });

    assert.equal(res.status, 200);
    assert.equal((await Child.findById(child._id)).arabicLevel, 2);
  });

  it("prevents Quran placement after teacher confirmation", async () => {
    await recite();
    assert.equal((await confirm()).status, 200);

    const res = await api(`/children/${child._id}/placement`, {
      method: "POST",
      token: parent.token,
      body: { track: "quran" },
    });

    assert.equal(res.status, 409);
    assert.equal((await Child.findById(child._id)).quranLevel, 2);
  });

  it("allows only one concurrent level-up confirmation", async () => {
    await recite();

    const results = await Promise.all([confirm(), confirm()]);

    assert.equal(results.filter((r) => r.status === 200).length, 1);
    assert.equal(results.filter((r) => r.status === 409).length, 1);
    assert.equal((await Child.findById(child._id)).quranLevel, 2);
  });
});
