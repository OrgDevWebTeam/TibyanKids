// The child's day (BE-04): GET /children/:id/today and the job that makes the plans

import { addDays, startOfDay } from "../../../src/shared/days.js";
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { startTestApp, stopTestApp, api, registerParent, createChild } from "../../helpers/api.js";
import ArabicAttempt from "../../../src/features/arabic/models/ArabicAttempt.js";
import { ARABIC } from "../../../src/features/arabic/services/arabicItems.js";
import Child from "../../../src/features/children/models/Child.js";
import Content from "../../../src/features/content/models/Content.js";
import DailyPlan from "../../../src/features/tasks/models/DailyPlan.js";
import LearnerProfile from "../../../src/features/progress/models/LearnerProfile.js";
import Progress from "../../../src/features/progress/models/Progress.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import { makeDailyPlans, planFor } from "../../../src/features/tasks/services/dailyPlans.js";
import { AYAT } from "../../../src/features/quran/services/referenceAyat.js";
const { default: config } = await import("../../../src/shared/settings/env.js");

const oid = () => new mongoose.Types.ObjectId();

describe("the child's day (BE-04)", () => {
  let parent;
  let other;
  let child;

  before(async () => {
    await startTestApp();
    await DailyPlan.init();
    parent = await registerParent();
    other = await registerParent();
  });
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [
      DailyPlan,
      LearnerProfile,
      QuranAttempt,
      Progress,
      Content,
      ArabicAttempt,
      Child,
    ]) {
      await Model.deleteMany({});
    }
    child = await activeChild(parent);
  });

  async function activeChild(owner) {
    const made = await createChild(owner.token);
    const res = await api("/consents", {
      method: "POST",
      token: owner.token,
      body: { childId: made.id, status: "granted", policyVersion: "v1" },
    });
    assert.equal(res.status, 201);
    return Child.findById(made.id);
  }

  // Written directly: the planner only reads these fields
  const lesson = async (fields = {}) => {
    const _id = oid();
    await Content.collection.insertOne({
      _id,
      rootId: _id,
      title: "Lesson",
      type: "lesson",
      domain: "arabic",
      ageBand: child.ageBand,
      level: 1,
      estimatedMinutes: 5,
      status: "published",
      createdAt: new Date(),
      ...fields,
    });
    return _id;
  };
  const progress = (contentId, status) =>
    Progress.collection.insertOne({
      familyId: child.familyId,
      childId: child._id,
      contentId,
      status,
      updatedAt: new Date(),
    });
  const today = (owner, id = child._id) => api(`/children/${id}/today`, { token: owner.token });

  it("a new child starts at the first ayah, and the plan says why", async () => {
    const { status, json } = await today(parent);
    assert.equal(status, 200);
    assert.equal(json.plan.rulesVersion, 4);
    assert.deepEqual(json.plan.items, [
      {
        kind: "ayah",
        done: false,
        reasonRule: "continue_quran",
        surah: AYAT[0].surah,
        ayah: AYAT[0].ayah,
        text: AYAT[0].text,
      },
    ]);
  });

  it("resumes the unfinished lesson", async () => {
    const started = await lesson({ title: "Started", domain: "quran" });
    await progress(started, "in_progress");

    const { json } = await today(parent);
    const lessons = json.plan.items.filter((item) => item.kind === "content");
    assert.deepEqual(
      lessons.map(({ reasonRule, contentId, title }) => [reasonRule, contentId, title]),
      [["resume_lesson", String(started), "Started"]],
    );
  });

  it("gives the Arabic planet's day at the child's level, done once each item is finished", async () => {
    await Child.updateOne({ _id: child._id }, { arabicLevel: 0 });
    const { json } = await today(parent);
    assert.deepEqual(json.plan.items.at(-1), {
      kind: "arabic",
      done: false,
      reasonRule: "arabic_day",
      level: "letters",
      count: 3,
    });

    // Today's three letters traced: the mission is done, and the plan is the same
    for (const itemCode of ["L-ALIF", "L-BA", "L-TA"]) {
      await ArabicAttempt.create({
        familyId: child.familyId,
        childId: child._id,
        stage: "letters",
        itemCode,
        clientAttemptId: randomUUID(),
        correct: true,
      });
    }
    const after = await today(parent);
    assert.deepEqual(after.json.plan.items.at(-1), { ...json.plan.items.at(-1), done: true });
  });

  it("follows the child's Arabic level", async () => {
    await Child.updateOne({ _id: child._id }, { arabicLevel: 4 });
    const { json } = await today(parent);
    const arabic = json.plan.items.at(-1);
    assert.deepEqual([arabic.level, arabic.count], ["sentences", 5]);
  });

  it("starts a beginner with letters, whatever the Arabic test alone said", async () => {
    await Child.updateOne({ _id: child._id }, { quranLevel: 0, arabicLevel: 2, level: "beginner" });
    const arabic = async () => (await today(parent)).json.plan.items.at(-1);
    let item = await arabic();
    assert.deepEqual([item.level, item.count], ["letters", 3]);
    const planet = () => api(`/children/${child._id}/arabic/today`, { token: parent.token });
    assert.equal((await planet()).json.level, "letters");

    // A teacher sets the level after the day's plan was made: the task and the planet follow it
    await Child.updateOne({ _id: child._id }, { level: "advanced" });
    item = await arabic();
    assert.deepEqual([item.level, item.count], ["sentences", 5]);
    assert.equal((await planet()).json.level, "sentences");
  });

  it("goes on to the child's own Arabic level once every letter is finished, and the day's task stays done", async () => {
    await Child.updateOne({ _id: child._id }, { quranLevel: 0, arabicLevel: 2, level: "beginner" });
    const planet = async () =>
      (await api(`/children/${child._id}/arabic/today`, { token: parent.token })).json.level;
    const trace = (createdAt) =>
      ArabicAttempt.collection.insertMany(
        ARABIC.letters.map(({ code }) => ({
          familyId: child.familyId,
          childId: child._id,
          stage: "letters",
          itemCode: code,
          clientAttemptId: randomUUID(),
          correct: true,
          createdAt,
        })),
      );
    const arabic = async () =>
      (await today(parent)).json.plan.items.find((item) => item.kind === "arabic");
    assert.deepEqual([await planet(), (await arabic()).done], ["letters", false]);
    await trace(new Date());
    assert.equal(await planet(), "words");
    const { level, done } = await arabic();
    assert.deepEqual([level, done], ["letters", true]);
  });

  it("continues after the last accepted ayah", async () => {
    await QuranAttempt.collection.insertOne({
      familyId: child.familyId,
      childId: child._id,
      clientAttemptId: randomUUID(),
      surah: AYAT[2].surah,
      ayah: AYAT[2].ayah,
      result: { decision: "accepted", findings: [] },
      createdAt: new Date(),
    });
    const { json } = await today(parent);
    const quran = json.plan.items.find((item) => item.reasonRule === "continue_quran");
    assert.deepEqual([quran.surah, quran.ayah], [AYAT[3].surah, AYAT[3].ayah]);
  });

  it("reviews repeated mistakes from the previous week only", async () => {
    const date = addDays("2026-12-06", config.weekStartsOn);
    const timeZone = "Asia/Amman";
    const from = startOfDay(addDays(date, -7), timeZone);
    const to = startOfDay(date, timeZone);

    const attempt = (ayah, createdAt, decision = "error", teacherDecision = null) => ({
      familyId: child.familyId,
      childId: child._id,
      clientAttemptId: randomUUID(),
      surah: 1,
      ayah,
      result: {
        decision,
        findings: [
          {
            wordIndex: 0,
            code: "wrong_word",
            category: "recitation",
          },
        ],
      },
      teacherDecision,
      createdAt,
    });

    await QuranAttempt.collection.insertMany([
      // Older mistakes must not influence the weekly review.
      attempt(5, new Date(from.getTime() - 3000)),
      attempt(5, new Date(from.getTime() - 2000)),
      attempt(5, new Date(from.getTime() - 1000)),

      // Valid repeated mistakes in the previous week.
      attempt(3, from),
      attempt(3, new Date(from.getTime() + 1000)),

      // Uncertain results are not confirmed mistakes.
      attempt(4, new Date(from.getTime() + 2000), "uncertain"),
      attempt(4, new Date(from.getTime() + 3000), "uncertain"),

      // Teacher decisions override AI errors.
      attempt(4, new Date(from.getTime() + 4000), "error", "accepted"),
      attempt(4, new Date(from.getTime() + 5000), "error", "accepted"),

      // Poor audio must not count.
      attempt(4, new Date(from.getTime() + 6000), "error", "poor_audio"),
      attempt(4, new Date(from.getTime() + 7000), "error", "poor_audio"),

      // Attempts in the new week must not count.
      attempt(6, to),
      attempt(6, new Date(to.getTime() + 1000)),
      attempt(6, new Date(to.getTime() + 2000)),
    ]);

    const plan = await planFor(child, { date, timeZone });
    const review = plan.items.find((item) => item.reasonRule === "review_errors");

    assert.ok(review);
    assert.equal(review.surah, 1);
    assert.equal(review.ayah, 3);
    assert.equal(plan.rulesVersion, 4);
  });

  it("does not review old mistakes when the previous week has no attempts", async () => {
    const date = addDays("2026-12-06", config.weekStartsOn);
    const timeZone = "Asia/Amman";

    await LearnerProfile.create({
      familyId: child.familyId,
      childId: child._id,
      repeatedErrors: [
        {
          surah: 1,
          ayah: 5,
          wordIndex: 0,
          code: "wrong_word",
          count: 5,
          lastAt: startOfDay(addDays(date, -10), timeZone),
        },
      ],
    });

    const plan = await planFor(child, { date, timeZone });

    assert.ok(!plan.items.some((item) => item.reasonRule === "review_errors"));
  });

  it("is made once a day and then kept, even when asked at the same moment", async () => {
    const answers = await Promise.all([today(parent), today(parent), today(parent)]);
    assert.ok(answers.every((answer) => answer.status === 200));
    assert.equal(await DailyPlan.countDocuments({ childId: child._id }), 1);

    // A lesson published later does not change today's plan
    await lesson({ title: "Later" });
    const again = await today(parent);
    assert.deepEqual(again.json.plan, answers[0].json.plan);
  });

  it("needs consent, and another family cannot see it", async () => {
    assert.equal((await today(other)).status, 404);

    const waiting = await createChild(parent.token);
    assert.equal((await today(parent, waiting.id)).status, 403);
    assert.equal(await DailyPlan.countDocuments({ childId: waiting.id }), 0);
  });

  it("the job plans each active child once, and only them", async () => {
    await createChild(parent.token); // no consent yet: no plan
    const second = await activeChild(other);
    const now = new Date();

    assert.equal(await makeDailyPlans({ now }), 2);
    assert.equal(await makeDailyPlans({ now }), 0);
    const planned = (await DailyPlan.find({}).lean()).map((plan) => String(plan.childId)).sort();
    assert.deepEqual(planned, [String(child._id), String(second._id)].sort());
  });

  it("one child's problem does not stop the others", async (t) => {
    await activeChild(other);
    const real = LearnerProfile.findOne.bind(LearnerProfile);
    let calls = 0;
    t.mock.method(LearnerProfile, "findOne", (...args) => {
      calls += 1;
      if (calls === 1) throw new Error("database down");
      return real(...args);
    });
    t.mock.method(console, "error", () => {});

    assert.equal(await makeDailyPlans(), 1);
  });

  it("uses the family's day, not the server's", async () => {
    // 22:30 UTC on 30 November is already 1 December in Amman (UTC+3)
    const now = new Date("2026-11-30T22:30:00Z");
    await makeDailyPlans({ now, timeZone: "Asia/Amman" });
    const plan = await DailyPlan.findOne({ childId: child._id }).lean();
    assert.equal(plan.date, "2026-12-01");
    assert.equal(plan.timeZone, "Asia/Amman");
    // Asking for it again gives the same plan
    assert.equal(
      String((await planFor(child, { date: "2026-12-01", timeZone: "Asia/Amman" }))._id),
      String(plan._id),
    );
  });
});
