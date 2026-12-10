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
} from "../helpers/api.js";
import Child from "../../src/Models/Child.js";
import QuranAttempt from "../../src/Models/QuranAttempt.js";
import QuranSession from "../../src/Models/QuranSession.js";
import AuditEvent from "../../src/Models/AuditEvent.js";

describe("Quran level-up (BE-16)", () => {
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

  async function completedSession({
    decision = "accepted",
    teacherDecision = null,
    level = "beginner",
    status = "completed",
  } = {}) {
    const tries = [];
    const now = new Date();

    for (let ayah = 1; ayah <= 4; ayah += 1) {
      const { insertedId } = await QuranAttempt.collection.insertOne({
        familyId: child.familyId,
        childId: child._id,
        clientAttemptId: randomUUID(),
        surah: 112,
        ayah,
        level,
        result: {
          decision,
          findings: [],
        },
        teacherDecision,
        createdAt: now,
      });

      tries.push({
        attemptId: insertedId,
        ayah,
        decision,
        at: now,
      });
    }

    await QuranSession.collection.insertOne({
      familyId: child.familyId,
      childId: child._id,
      surah: 112,
      status,
      currentAyah: 4,
      startedAt: now,
      deadlineAt: new Date(now.getTime() + 600000),
      endedAt: now,
      resumedFrom: null,
      tries,
    });
  }

  async function successfulSessions(count = 3) {
    for (let i = 0; i < count; i += 1) {
      await completedSession();
    }
  }

  const eligibility = (who = teacher) =>
    api(`/teacher/children/${child._id}/level-up`, {
      token: who.token,
    });

  const confirm = (who = teacher, currentLevel = 0) =>
    api(`/teacher/children/${child._id}/level-up/confirm`, {
      method: "POST",
      token: who.token,
      body: {
        currentLevel,
        confirm: true,
      },
    });

  it("AI results establish eligibility but never promote automatically", async () => {
    await successfulSessions();

    const response = await eligibility();

    assert.equal(response.status, 200);
    assert.equal(response.json.eligibility.eligible, true);
    assert.equal(response.json.eligibility.successfulSessions, 3);

    const saved = await Child.findById(child._id);
    assert.equal(saved.quranLevel, 0);
  });

  it("refuses promotion with insufficient sessions", async () => {
    await successfulSessions(2);

    const response = await confirm();

    assert.equal(response.status, 409);
    assert.equal((await Child.findById(child._id)).quranLevel, 0);
  });

  it("does not count unresolved uncertain sessions", async () => {
    await successfulSessions(2);
    await completedSession({ decision: "uncertain" });

    const response = await eligibility();

    assert.equal(response.status, 200);
    assert.equal(response.json.eligibility.eligible, false);
    assert.equal(response.json.eligibility.successfulSessions, 2);
  });

  it("counts uncertain results accepted by a teacher", async () => {
    await successfulSessions(2);

    await completedSession({
      decision: "uncertain",
      teacherDecision: "accepted",
    });

    const response = await eligibility();

    assert.equal(response.status, 200);
    assert.equal(response.json.eligibility.eligible, true);
  });

  it("teacher errors and poor audio override AI acceptance", async () => {
    await successfulSessions(2);

    await completedSession({
      teacherDecision: "error",
    });

    await completedSession({
      teacherDecision: "poor_audio",
    });

    const response = await eligibility();

    assert.equal(response.status, 200);
    assert.equal(response.json.eligibility.successfulSessions, 2);
    assert.equal(response.json.eligibility.eligible, false);
  });

  it("excludes incomplete sessions and incorrect difficulty", async () => {
    await successfulSessions(2);

    await completedSession({ status: "incomplete" });
    await completedSession({ level: "advanced" });

    const response = await eligibility();

    assert.equal(response.status, 200);
    assert.equal(response.json.eligibility.successfulSessions, 2);
    assert.equal(response.json.eligibility.eligible, false);
  });

  it("allows the assigned teacher to confirm and audits the promotion", async () => {
    await successfulSessions();

    const response = await confirm();

    assert.equal(response.status, 200);
    assert.equal(response.json.previousLevel, 0);
    assert.equal(response.json.quranLevel, 1);

    const saved = await Child.findById(child._id);

    assert.equal(saved.quranLevel, 1);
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
    await successfulSessions();

    assert.equal((await eligibility(otherTeacher)).status, 404);

    assert.equal((await confirm(otherTeacher)).status, 404);
  });

  it("refuses parent access", async () => {
    await successfulSessions();

    assert.equal((await confirm(parent)).status, 403);
  });

  it("rejects duplicate confirmation", async () => {
    await successfulSessions();

    assert.equal((await confirm()).status, 200);
    assert.equal((await confirm()).status, 409);

    assert.equal((await Child.findById(child._id)).quranLevel, 1);
  });

  it("does not reuse sessions after promotion", async () => {
    await successfulSessions();

    assert.equal((await confirm()).status, 200);

    const response = await eligibility();

    assert.equal(response.status, 200);
    assert.equal(response.json.eligibility.successfulSessions, 0);
    assert.equal(response.json.eligibility.eligible, false);

    assert.equal((await confirm(teacher, 1)).status, 409);
  });

  it("does not promote beyond level five", async () => {
    await Child.updateOne({ _id: child._id }, { $set: { quranLevel: 5 } });

    const response = await eligibility();

    assert.equal(response.status, 200);
    assert.equal(response.json.eligibility.nextLevel, null);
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
    await successfulSessions();
    assert.equal((await confirm()).status, 200);

    const res = await api(`/children/${child._id}/placement`, {
      method: "POST",
      token: parent.token,
      body: { track: "quran" },
    });

    assert.equal(res.status, 409);
    assert.equal((await Child.findById(child._id)).quranLevel, 1);
  });

  it("allows only one concurrent level-up confirmation", async () => {
    await successfulSessions();

    const results = await Promise.all([confirm(), confirm()]);

    assert.equal(results.filter((r) => r.status === 200).length, 1);
    assert.equal(results.filter((r) => r.status === 409).length, 1);
    assert.equal((await Child.findById(child._id)).quranLevel, 1);
  });
});
