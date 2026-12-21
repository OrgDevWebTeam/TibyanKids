// One Quran lesson a day, and the teacher's "Repeat lesson" (src/quran/quranLessons.js)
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
import AuditEvent from "../../src/Models/AuditEvent.js";
import Child from "../../src/Models/Child.js";
import QuranAttempt from "../../src/Models/QuranAttempt.js";
import QuranLesson from "../../src/Models/QuranLesson.js";
import QuranSession from "../../src/Models/QuranSession.js";

describe("Quran lessons", () => {
  let admin;
  let teacher;
  let otherTeacher;
  let parent;
  let child;

  before(async () => {
    await startTestApp();
    await QuranLesson.init();
    admin = await makeStaff("platform_admin");
    teacher = await makeStaff("teacher");
    otherTeacher = await makeStaff("teacher");
  });
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [QuranLesson, QuranSession, QuranAttempt]) await Model.deleteMany({});
    parent = await registerParent();
    const made = await createChild(parent.token);
    const consent = await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: made.id, status: "granted", policyVersion: "v1" },
    });
    assert.ok(consent.status < 300);
    child = await Child.findById(made.id);
    const assigned = await api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: teacher.id, childId: made.id },
    });
    assert.ok(assigned.status < 300);
  });

  const goOn = () =>
    api(`/children/${child._id}/quran-sessions/continue`, {
      method: "POST",
      token: parent.token,
    });
  const repeat = (who = teacher) =>
    api(`/teacher/children/${child._id}/quran-lessons/repeat`, {
      method: "POST",
      token: who.token,
    });

  async function finish(session) {
    for (let ayah = session.currentAyah; ayah <= session.lastAyah; ayah += 1) {
      const { insertedId } = await QuranAttempt.collection.insertOne({
        familyId: child.familyId,
        childId: child._id,
        clientAttemptId: randomUUID(),
        surah: session.surah,
        ayah,
        level: "beginner",
        result: { decision: "accepted", findings: [] },
        createdAt: new Date(),
      });
      const counted = await api(`/children/${child._id}/quran-sessions/${session.id}/attempts`, {
        method: "POST",
        token: parent.token,
        body: { attemptId: String(insertedId) },
      });
      assert.equal(counted.status, 200);
    }
  }

  it("gives the finished lesson again, the same day, only when the teacher asks", async () => {
    // Nothing finished yet: nothing to repeat
    assert.deepEqual([(await repeat()).status, (await repeat()).json.error], [409, "no_lesson"]);

    const first = (await goOn()).json.session;
    // A lesson still open: it is finished first
    assert.equal((await repeat()).json.error, "lesson_open");
    await finish(first);
    assert.equal((await goOn()).json.error, "lesson_done");

    const asked = await repeat();
    assert.equal(asked.status, 201);
    assert.deepEqual(
      [asked.json.lesson.surah, asked.json.lesson.fromAyah, asked.json.lesson.toAyah],
      [1, 1, 5],
    );
    assert.equal(asked.json.lesson.repeat, true);
    // Asked twice: one lesson waits
    assert.equal((await repeat()).json.error, "lesson_open");
    assert.equal(await AuditEvent.countDocuments({ action: "quran_lesson.repeat_requested" }), 1);

    // The same ayat again, from the first
    const again = (await goOn()).json.session;
    assert.notEqual(again.id, first.id);
    assert.deepEqual([again.surah, again.currentAyah, again.lastAyah], [1, 1, 5]);
    await finish(again);
    assert.equal((await goOn()).json.error, "lesson_done");

    // The next day: the next ayat of the plan, not the repeat's again
    await QuranLesson.updateMany({}, { $set: { day: "2000-01-01" } });
    const next = (await goOn()).json.session;
    assert.deepEqual([next.firstAyah, next.lastAyah], [6, 7]);

    const listed = await api(`/teacher/children/${child._id}/quran-lessons`, {
      token: teacher.token,
    });
    assert.equal(listed.status, 200);
    assert.deepEqual(
      listed.json.lessons.map(({ fromAyah, status, repeat: again }) => [fromAyah, status, again]),
      [
        [6, "open", false],
        [1, "done", true],
        [1, "done", false],
      ],
    );
  });

  it("is only for the child's own teacher", async () => {
    assert.equal((await repeat(otherTeacher)).status, 404);
    assert.equal(
      (
        await api(`/teacher/children/${child._id}/quran-lessons/repeat`, {
          method: "POST",
          token: parent.token,
        })
      ).status,
      403,
    );
    assert.equal(
      (await api(`/teacher/children/${child._id}/quran-lessons`, { token: otherTeacher.token }))
        .status,
      404,
    );
  });
});
