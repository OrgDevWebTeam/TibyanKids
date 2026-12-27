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
} from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Child from "../../../src/features/children/models/Child.js";
import DailyPlan from "../../../src/features/tasks/models/DailyPlan.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import QuranLesson from "../../../src/features/quran/models/QuranLesson.js";
import QuranPlan from "../../../src/features/quran/models/QuranPlan.js";
import QuranSession from "../../../src/features/quran/models/QuranSession.js";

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

  // A plan of one day
  const oneDay = (surah, fromAyah, toAyah) => ({ days: [{ surah, fromAyah, toAyah }] });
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
    const days = [
      { surah: 1, fromAyah: 2, toAyah: 4 },
      { surah: 112, fromAyah: 1, toAyah: 4 },
    ];
    const saved = await save("beginner", { days });
    assert.equal(saved.status, 200);
    assert.deepEqual(
      { ...saved.json.plan, updatedAt: undefined },
      {
        level: "beginner",
        days,
        updatedAt: undefined,
      },
    );
    assert.equal((await save("beginner", oneDay(1, 2, 4))).status, 200);

    const list = await api("/content/quran-plans", { token: admin.token });
    assert.equal(list.status, 200);
    assert.deepEqual(
      list.json.plans.map(({ level, days }) => [level, days?.length ?? null]),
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
    assert.equal(cleared.json.plan.days, null);
    assert.equal(await QuranPlan.countDocuments(), 0);
    assert.equal(await AuditEvent.countDocuments({ action: "quran_plan.saved" }), 2);
    assert.equal(await AuditEvent.countDocuments({ action: "quran_plan.cleared" }), 1);
  });

  it("refuses ayat the app does not have, an unknown level and anyone but content staff", async () => {
    assert.equal((await save("beginner", oneDay(1, 5, 9))).status, 400);
    assert.equal((await save("beginner", oneDay(1, 4, 2))).status, 400);
    assert.equal((await save("beginner", oneDay(2, 1, 3))).status, 400);
    assert.equal((await save("beginner", { days: [] })).status, 400);
    // An ayah twice
    const twice = { days: [...oneDay(1, 1, 3).days, ...oneDay(1, 3, 4).days] };
    const refused = await save("beginner", twice);
    assert.deepEqual(
      [refused.status, refused.json.message],
      [400, "Day 2: ayah 1:3 is already in the plan"],
    );
    assert.equal((await save("expert", oneDay(1, 1, 3))).status, 404);
    assert.equal((await save("beginner", oneDay(1, 1, 3), parent)).status, 403);
    assert.equal((await save("beginner", oneDay(1, 1, 3), teacher)).status, 403);
    assert.equal((await api("/content/quran-plans", { token: parent.token })).status, 403);
    assert.equal(await QuranPlan.countDocuments(), 0);
  });

  it("opens the plan's day, and ends the session after its last ayah", async () => {
    await save("beginner", oneDay(1, 2, 3));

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

    // The plan is finished: the teacher decides what is next
    const goOn = () =>
      api(`/children/${child._id}/quran-sessions/continue`, {
        method: "POST",
        token: parent.token,
      });
    const over = await goOn();
    assert.deepEqual([over.status, over.json.error], [409, "plan_done"]);

    // A day the content admin puts before it opens too, and only that one
    await save("beginner", {
      days: [
        { surah: 112, fromAyah: 1, toAyah: 2 },
        { surah: 1, fromAyah: 2, toAyah: 3 },
      ],
    });
    const added = (await goOn()).json.session;
    assert.deepEqual([added.surah, added.firstAyah, added.lastAyah], [112, 1, 2]);
  });

  it("gives the plan's days in order, one after the other, across surahs", async () => {
    const days = [
      { surah: 112, fromAyah: 1, toAyah: 2 },
      { surah: 1, fromAyah: 1, toAyah: 4 },
      { surah: 112, fromAyah: 3, toAyah: 4 },
    ];
    await save("beginner", { days });
    const lessons = [];
    for (let day = 0; day < 3; day += 1) {
      const { session } = (await start(1)).json;
      lessons.push({ surah: session.surah, fromAyah: session.firstAyah, toAyah: session.lastAyah });
      for (let ayah = session.firstAyah; ayah <= session.lastAyah; ayah += 1) {
        await api(`/children/${child._id}/quran-sessions/${session.id}/attempts`, {
          method: "POST",
          token: parent.token,
          body: { attemptId: await accepted(session.surah, ayah) },
        });
      }
    }
    assert.deepEqual(lessons, days);
  });

  it("another level's plan changes nothing for this child", async () => {
    await save("advanced", oneDay(112, 1, 2));
    const started = await start(112);
    // No plan for a beginner: the default lesson, five ayat from the first surah
    assert.deepEqual(
      [started.json.session.surah, started.json.session.firstAyah, started.json.session.lastAyah],
      [1, 1, 5],
    );
  });

  it("plans the day's ayah from the plan", async () => {
    await save("beginner", oneDay(113, 3, 5));
    const today = await api(`/children/${child._id}/today`, { token: parent.token });
    assert.equal(today.status, 200);
    const ayah = today.json.plan.items.find((item) => item.kind === "ayah");
    assert.deepEqual([ayah.surah, ayah.ayah], [113, 3]);
  });

  it("the level-up needs every ayah of the plan, and only those", async () => {
    await save("beginner", oneDay(108, 1, 3));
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
