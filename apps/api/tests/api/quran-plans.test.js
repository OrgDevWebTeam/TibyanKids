// The content admin's Quran plan of each checker level: saved and cleared by staff only, and
// followed by the child's sessions, the day's ayah and the level-up.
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
import DailyPlan from "../../src/Models/DailyPlan.js";
import QuranAttempt from "../../src/Models/QuranAttempt.js";
import QuranLesson from "../../src/Models/QuranLesson.js";
import QuranPlan from "../../src/Models/QuranPlan.js";
import QuranSession from "../../src/Models/QuranSession.js";

describe("Quran plans", () => {
  let admin;
  let contentAdmin;
  let teacher;
  let parent;
  let child;

  before(async () => {
    await startTestApp();
    await QuranSession.init();
    admin = await makeStaff("platform_admin");
    contentAdmin = await makeStaff("content_admin");
    parent = await registerParent();
  });
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [QuranPlan, QuranSession, QuranAttempt, DailyPlan, QuranLesson]) {
      await Model.deleteMany({});
    }
    const made = await createChild(parent.token);
    const consent = await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: made.id, status: "granted", policyVersion: "v1" },
    });
    assert.equal(consent.status, 201);
    child = await Child.findByIdAndUpdate(
      made.id,
      { $set: { quranLevel: 0 } },
      { returnDocument: "after" },
    );
    teacher = await makeStaff("teacher");
    const assigned = await api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: teacher.id, childId: String(child._id) },
    });
    assert.ok(assigned.status < 300);
  });

  const save = (level, body, who = contentAdmin) =>
    api(`/content/quran-plans/${level}`, { method: "PUT", token: who.token, body });
  const start = (surah) =>
    api(`/children/${child._id}/quran-sessions`, {
      method: "POST",
      token: parent.token,
      body: { surah },
    });

  // A saved accepted attempt, as the upload endpoint leaves it
  async function accepted(surah, ayah) {
    const { insertedId } = await QuranAttempt.collection.insertOne({
      familyId: child.familyId,
      childId: child._id,
      clientAttemptId: randomUUID(),
      surah,
      ayah,
      level: "beginner",
      result: { decision: "accepted", findings: [] },
      createdAt: new Date(),
    });
    return String(insertedId);
  }

  it("lets content staff save, read and clear a level's plan, and audits it", async () => {
    const saved = await save("beginner", { surah: 1, fromAyah: 2, toAyah: 4, ayatPerLesson: 2 });
    assert.equal(saved.status, 200);
    assert.deepEqual(
      { ...saved.json.plan, updatedAt: undefined },
      {
        level: "beginner",
        surah: 1,
        fromAyah: 2,
        toAyah: 4,
        ayatPerLesson: 2,
        updatedAt: undefined,
      },
    );
    // Without the number of ayat, a lesson has the default
    const plain = await save("beginner", { surah: 1, fromAyah: 2, toAyah: 4 });
    assert.equal(plain.json.plan.ayatPerLesson, 5);

    const list = await api("/content/quran-plans", { token: admin.token });
    assert.equal(list.status, 200);
    assert.deepEqual(
      list.json.plans.map(({ level, surah }) => [level, surah]),
      [
        ["beginner", 1],
        ["intermediate", null],
        ["advanced", null],
      ],
    );

    const cleared = await api("/content/quran-plans/beginner", {
      method: "DELETE",
      token: admin.token,
    });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.json.plan.surah, null);
    assert.equal(await QuranPlan.countDocuments(), 0);
    assert.equal(await AuditEvent.countDocuments({ action: "quran_plan.saved" }), 2);
    assert.equal(await AuditEvent.countDocuments({ action: "quran_plan.cleared" }), 1);
  });

  it("refuses ayat the app does not have, an unknown level and anyone but content staff", async () => {
    assert.equal((await save("beginner", { surah: 1, fromAyah: 5, toAyah: 9 })).status, 400);
    assert.equal((await save("beginner", { surah: 1, fromAyah: 4, toAyah: 2 })).status, 400);
    assert.equal((await save("beginner", { surah: 2, fromAyah: 1, toAyah: 3 })).status, 400);
    const none = { surah: 1, fromAyah: 1, toAyah: 3, ayatPerLesson: 0 };
    assert.equal((await save("beginner", none)).status, 400);
    assert.equal((await save("expert", { surah: 1, fromAyah: 1, toAyah: 3 })).status, 404);
    assert.equal(
      (await save("beginner", { surah: 1, fromAyah: 1, toAyah: 3 }, parent)).status,
      403,
    );
    assert.equal(
      (await save("beginner", { surah: 1, fromAyah: 1, toAyah: 3 }, teacher)).status,
      403,
    );
    assert.equal((await api("/content/quran-plans", { token: parent.token })).status, 403);
    assert.equal(await QuranPlan.countDocuments(), 0);
  });

  it("opens the plan's surah and range, and ends the session after its last ayah", async () => {
    await save("beginner", { surah: 1, fromAyah: 2, toAyah: 3 });

    // Asked for Al-Ikhlas, the beginner gets the plan's lesson: Al-Fatiha 2-3
    const started = await start(112);
    assert.equal(started.status, 201);
    const { session } = started.json;
    assert.deepEqual(
      [session.surah, session.currentAyah, session.firstAyah, session.lastAyah],
      [1, 2, 2, 3],
    );

    for (const ayah of [2, 3]) {
      const counted = await api(`/children/${child._id}/quran-sessions/${session.id}/attempts`, {
        method: "POST",
        token: parent.token,
        body: { attemptId: await accepted(1, ayah) },
      });
      assert.equal(counted.status, 200);
      assert.equal(counted.json.session.status, ayah === 3 ? "completed" : "active");
    }

    // Today's lesson is done; the next day, the plan is finished: the teacher decides what is next
    const goOn = () =>
      api(`/children/${child._id}/quran-sessions/continue`, {
        method: "POST",
        token: parent.token,
      });
    const today = await goOn();
    assert.deepEqual([today.status, today.json.error], [409, "lesson_done"]);
    await QuranLesson.updateMany({}, { $set: { day: "2000-01-01" } });
    const tomorrow = await goOn();
    assert.deepEqual([tomorrow.status, tomorrow.json.error], [409, "plan_done"]);
  });

  it("splits the plan into lessons of its number of ayat, one a day", async () => {
    await save("beginner", { surah: 1, fromAyah: 1, toAyah: 7, ayatPerLesson: 3 });
    const lessons = [];
    for (let day = 0; day < 3; day += 1) {
      const { session } = (await start(1)).json;
      lessons.push([session.firstAyah, session.lastAyah]);
      for (let ayah = session.firstAyah; ayah <= session.lastAyah; ayah += 1) {
        await api(`/children/${child._id}/quran-sessions/${session.id}/attempts`, {
          method: "POST",
          token: parent.token,
          body: { attemptId: await accepted(1, ayah) },
        });
      }
      await QuranLesson.updateMany({}, { $set: { day: "2000-01-01" } });
    }
    assert.deepEqual(lessons, [
      [1, 3],
      [4, 6],
      [7, 7],
    ]);
  });

  it("another level's plan changes nothing for this child", async () => {
    await save("advanced", { surah: 112, fromAyah: 1, toAyah: 2 });
    const started = await start(112);
    // No plan for a beginner: the default lesson, five ayat from the first surah
    assert.deepEqual(
      [started.json.session.surah, started.json.session.firstAyah, started.json.session.lastAyah],
      [1, 1, 5],
    );
  });

  it("plans the day's ayah from the plan", async () => {
    await save("beginner", { surah: 113, fromAyah: 3, toAyah: 5 });
    const today = await api(`/children/${child._id}/today`, { token: parent.token });
    assert.equal(today.status, 200);
    const ayah = today.json.plan.items.find((item) => item.kind === "ayah");
    assert.deepEqual([ayah.surah, ayah.ayah], [113, 3]);
  });

  it("the level-up needs every ayah of the plan, and only those", async () => {
    await save("beginner", { surah: 108, fromAyah: 1, toAyah: 3 });
    const eligibility = () =>
      api(`/teacher/children/${child._id}/level-up`, { token: teacher.token });

    for (const ayah of [1, 2, 3]) await accepted(108, ayah);
    let response = await eligibility();
    assert.deepEqual(
      [response.json.eligibility.finished, response.json.eligibility.required],
      [3, 3],
    );
    assert.equal(response.json.eligibility.eligible, true);

    await api("/content/quran-plans/beginner", { method: "DELETE", token: contentAdmin.token });
    response = await eligibility();
    assert.equal(response.json.eligibility.required, 25);
    assert.equal(response.json.eligibility.eligible, false);
  });
});
