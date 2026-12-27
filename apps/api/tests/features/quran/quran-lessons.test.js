// One Quran lesson a day, never a finished one again (src/features/quran/services/quranLessons.js)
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
import QuranLesson from "../../../src/features/quran/models/QuranLesson.js";
import QuranSession from "../../../src/features/quran/models/QuranSession.js";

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

  it("gives the next ayat at once, and a teacher cannot give a finished lesson again", async () => {
    await finish((await goOn()).json.session);
    const repeat = await api(`/teacher/children/${child._id}/quran-lessons/repeat`, {
      method: "POST",
      token: teacher.token,
    });
    assert.equal(repeat.status, 404);

    const next = (await goOn()).json.session;
    assert.deepEqual([next.firstAyah, next.lastAyah], [6, 7]);
    const listed = await api(`/teacher/children/${child._id}/quran-lessons`, {
      token: teacher.token,
    });
    assert.equal(listed.status, 200);
    assert.deepEqual(
      listed.json.lessons.map(({ fromAyah, status }) => [fromAyah, status]),
      [
        [6, "open"],
        [1, "done"],
      ],
    );
  });

  it("still opens a lesson a teacher gave again before that ended", async () => {
    await finish((await goOn()).json.session);
    const done = await QuranLesson.findOne({ childId: child._id }).lean();
    await QuranLesson.create({
      familyId: done.familyId,
      childId: done.childId,
      level: done.level,
      surah: done.surah,
      fromAyah: done.fromAyah,
      toAyah: done.toAyah,
      status: "waiting",
      repeatOf: done._id,
    });
    const again = (await goOn()).json.session;
    assert.deepEqual([again.surah, again.currentAyah, again.lastAyah], [1, 1, 5]);
  });

  it("finishes the whole level in one day, then brings back what the teacher marked wrong", async () => {
    const quran = async () =>
      (await api(`/children/${child._id}/planet-progress`, { token: parent.token })).json.progress
        .quran;
    const lessons = [];
    for (let res = await goOn(); res.json.session; res = await goOn()) {
      const { session } = res.json;
      lessons.push(`${session.surah}:${session.firstAyah}-${session.lastAyah}`);
      await finish(session);
      assert.ok(lessons.length < 20);
    }
    assert.equal(new Set(lessons).size, lessons.length);
    const all = await quran();
    assert.ok(all.total > 0);
    assert.equal(all.completed, all.total);
    assert.equal((await goOn()).json.error, "plan_done");

    // Not finished after all: 100% needs it again, and the plan does not start over after it
    await QuranAttempt.collection.updateMany(
      { childId: child._id, surah: 1, ayah: { $in: [2, 4] } },
      { $set: { teacherDecision: "error" } },
    );
    assert.equal((await quran()).completed, all.total - 2);
    const { session } = (await goOn()).json;
    assert.deepEqual([session.surah, session.firstAyah, session.lastAyah], [1, 2, 4]);
    await finish(session);
    assert.equal((await quran()).completed, all.total);
    assert.equal((await goOn()).json.error, "plan_done");
  });

  it("shows them only to the child's own teacher", async () => {
    const path = `/teacher/children/${child._id}/quran-lessons`;
    assert.equal((await api(path, { token: otherTeacher.token })).status, 404);
    assert.equal((await api(path, { token: parent.token })).status, 403);
  });
});
