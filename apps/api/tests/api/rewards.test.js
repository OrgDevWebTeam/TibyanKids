// XP, level and streak (docs/contracts/rewards.md)
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../helpers/api.js";
import ArabicAttempt from "../../src/Models/ArabicAttempt.js";
import Assessment from "../../src/Models/Assessment.js";
import Child from "../../src/Models/Child.js";
import Content from "../../src/Models/Content.js";
import ParentObservation from "../../src/Models/ParentObservation.js";
import QuranAttempt from "../../src/Models/QuranAttempt.js";
import QuranLesson from "../../src/Models/QuranLesson.js";
import QuranSession from "../../src/Models/QuranSession.js";
import RewardEvent from "../../src/Models/RewardEvent.js";
import TaskAssignment from "../../src/Models/TaskAssignment.js";
import { addDays, dayOf } from "../../src/summaries/days.js";
import { ARABIC } from "../../src/arabic/arabicItems.js";

const DAY = 24 * 60 * 60 * 1000;
const newId = () => new mongoose.Types.ObjectId();

describe("a child's rewards (FR-GAM-001)", () => {
  let parent;
  let child;

  before(async () => {
    await startTestApp();
    await RewardEvent.init();
  });
  after(stopTestApp);

  beforeEach(async () => {
    parent = await registerParent();
    const made = await createChild(parent.token);
    await consent(made.id, "granted");
    child = await Child.findById(made.id);
  });

  const consent = async (childId, status) => {
    const body = { childId, status, policyVersion: "v1" };
    const res = await api("/consents", { method: "POST", token: parent.token, body });
    assert.equal(res.status, 201);
  };
  const rewards = async () => {
    const res = await api(`/children/${child.id}/rewards`, { token: parent.token });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    return res.json.rewards;
  };
  const post = (part, body) =>
    api(`/children/${child.id}${part}`, { method: "POST", token: parent.token, body });
  const letter = (code, clientAttemptId = randomUUID()) =>
    post(`/arabic/letters/${code}/complete`, { clientAttemptId });

  // Records as the app leaves them, saved directly so they can be on another day
  const owner = () => ({ familyId: child.familyId, childId: child._id });
  // A lesson of the whole surah, as the lesson of the day (src/quran/childLesson.js)
  const lessonOf = (surah, ayat) =>
    QuranLesson.create({
      ...owner(),
      level: "beginner",
      surah,
      fromAyah: 1,
      toAyah: ayat,
      status: "waiting",
    });
  const daysAgo = (days) => new Date(Date.now() - days * DAY);
  const recited = (at, decision = "accepted") =>
    QuranAttempt.collection.insertOne({
      ...owner(),
      clientAttemptId: randomUUID(),
      surah: 112,
      ayah: 4,
      level: "beginner",
      result: { decision, findings: [] },
      createdAt: at,
    });
  const surahDone = (at, surah = 112) =>
    QuranSession.collection.insertOne({
      ...owner(),
      surah,
      status: "completed",
      currentAyah: 4,
      startedAt: at,
      endedAt: at,
      tries: [],
    });

  it("starts as a beginner, no XP and no streak", async () => {
    const start = await rewards();
    assert.deepEqual(start.xp, { total: 0, today: 0, dailyLimit: 100 });
    assert.deepEqual(start.level, {
      name: "beginner",
      xp: 0,
      xpNeeded: 0,
      complete: false,
      waitingForTeacher: false,
      last: false,
    });
    assert.deepEqual(start.streak, { current: 0, longest: 0, activeToday: false });
    assert.equal(start.week.length, 7);
    assert.equal(start.week.at(-1).date, dayOf(new Date(), "UTC"));
  });

  it("gives 5 XP for an Arabic item, once", async () => {
    const first = await letter("L-BA", "same");
    assert.deepEqual(first.json.reward, {
      xp: 5,
      totalXp: 5,
      level: "beginner",
      levelUp: false,
      levelXp: { xp: 0, xpNeeded: 0 },
      // One letter is not the day's Arabic task (three letters)
      streak: 0,
    });
    assert.equal((await letter("L-BA")).json.reward.xp, 0);
    assert.equal((await rewards()).xp.total, 5);
  });

  it("never counts a try for the streak, and gives the XP once it is right", async () => {
    const item = ARABIC.meanings[0];
    const wrong = item.choices.find((choice) => choice.id !== item.answer).id;
    const answer = (choice) =>
      post(`/arabic/meanings/${item.code}/answer`, { clientAttemptId: randomUUID(), choice });
    const { reward } = (await answer(wrong)).json;
    assert.deepEqual([reward.xp, reward.streak], [0, 0]);
    assert.equal((await answer(item.answer)).json.reward.xp, 5);
  });

  it("gives 10 XP for each ayah the first time it is right, and 20 when the surah is completed", async () => {
    await lessonOf(112, 4);
    const { session } = (await post("/quran-sessions", { surah: 112 })).json;
    let last;
    for (const ayah of [1, 2, 3, 4]) {
      const { insertedId } = await QuranAttempt.collection.insertOne({
        ...owner(),
        clientAttemptId: randomUUID(),
        surah: 112,
        ayah,
        level: "beginner",
        result: { decision: "accepted", findings: [] },
        createdAt: new Date(),
      });
      last = await post(`/quran-sessions/${session.id}/attempts`, { attemptId: insertedId });
      assert.equal(last.status, 200);
      assert.equal(last.json.ayahReward.xp, 10);
      assert.equal("reward" in last.json, ayah === 4);
    }
    assert.equal(last.json.reward.xp, 20);
    assert.equal((await rewards()).xp.total, 60);
  });

  it("gives an ayah's XP once, and none for a wrong or uncertain one", async () => {
    await lessonOf(108, 3);
    const { session } = (await post("/quran-sessions", { surah: 108 })).json;
    const recite = async (id, ayah, decision) => {
      const { insertedId } = await QuranAttempt.collection.insertOne({
        ...owner(),
        clientAttemptId: randomUUID(),
        surah: 108,
        ayah,
        level: "beginner",
        result: { decision, findings: [] },
        createdAt: new Date(),
      });
      return (await post(`/quran-sessions/${id}/attempts`, { attemptId: insertedId })).json;
    };
    assert.equal("ayahReward" in (await recite(session.id, 1, "error")), false);
    assert.equal((await recite(session.id, 1, "accepted")).ayahReward.xp, 10);
    // An uncertain try keeps the child on the ayah: the next try is the one that counts
    assert.equal("ayahReward" in (await recite(session.id, 2, "uncertain")), false);
    assert.equal((await recite(session.id, 2, "accepted")).ayahReward.xp, 10);
    const last = await recite(session.id, 3, "accepted");
    assert.equal(last.ayahReward.xp, 10);
    assert.equal(last.reward.xp, 20);

    // The teacher gives the lesson again the same day: no XP for it again
    await lessonOf(108, 3);
    const again = (await post("/quran-sessions", { surah: 108 })).json.session;
    assert.equal((await recite(again.id, 1, "accepted")).ayahReward.xp, 0);
    assert.equal((await recite(again.id, 2, "accepted")).ayahReward.xp, 0);
    assert.equal((await rewards()).xp.total, 50);
  });

  it("gives XP for the same surah again on another day, not on the same day", async () => {
    await surahDone(daysAgo(1));
    await surahDone(daysAgo(1));
    assert.equal((await rewards()).xp.total, 20);
    await surahDone(new Date());
    assert.equal((await rewards()).xp.total, 40);
    await surahDone(new Date(), 108);
    assert.equal((await rewards()).xp.total, 60);
  });

  it("gives 15 XP for a story, once", async () => {
    const story = await Content.create({
      title: "A story",
      type: "story",
      ageBand: "9-11",
      language: "ar",
      domain: "character",
      level: 1,
      estimatedMinutes: 5,
      competencies: [newId()],
      createdBy: newId(),
      status: "published",
    });
    assert.equal((await post(`/stories/${story._id}/complete`)).json.reward.xp, 15);
    assert.equal((await post(`/stories/${story._id}/complete`)).json.reward.xp, 0);
  });

  it("gives 10 XP for a placement test, whatever the score", async () => {
    const { placement } = (await post("/placement", { track: "arabic" })).json;
    const answers = placement.questions.map(({ code, choices }) => ({
      code,
      choice: choices.at(-1).id,
    }));
    const done = await post(`/placement/${placement.id}/answers`, { answers });
    assert.equal(done.status, 200);
    assert.equal(done.json.reward.xp, 10);
    assert.equal(await Assessment.countDocuments({ childId: child._id }), 1);
  });

  it("gives 15 XP for a family task the parent saw, and none for one not seen", async () => {
    const observe = async (status, byId = false) => {
      const task = await Content.create({
        title: "A task",
        type: "task",
        ageBand: "9-11",
        language: "ar",
        domain: "character",
        level: 1,
        estimatedMinutes: 5,
        competencies: [newId()],
        createdBy: newId(),
        reviewedBy: newId(),
        approvedAt: new Date(),
        status: "published",
      });
      const { insertedId } = await TaskAssignment.collection.insertOne({
        ...owner(),
        taskId: task._id,
        assignedAt: new Date(),
        expiresAt: new Date(Date.now() + DAY),
        createdAt: new Date(),
      });
      const url = `/tasks/${insertedId}/observe`;
      const res = byId
        ? await api(url, { method: "POST", token: parent.token, body: { status } })
        : await post(url, { status });
      assert.equal(res.status, 201, JSON.stringify(res.json));
      return res.json.reward.xp;
    };
    assert.equal(await observe("not_observed"), 0);
    assert.equal(await observe("reminder"), 15);
    assert.equal(await observe("independent", true), 15);
    assert.equal(await ParentObservation.countDocuments({ childId: child._id }), 3);
  });

  it("stops at 100 XP a day, and XP alone never moves the level", async () => {
    const surahs = [1, 108, 112, 113];
    for (const surah of surahs) await surahDone(new Date(), surah);
    assert.equal((await rewards()).xp.today, 80);

    const given = [];
    for (const { code } of ARABIC.letters.slice(0, 3)) {
      given.push((await letter(code)).json.reward);
    }
    for (const { code, answer } of ARABIC.meanings.slice(0, 2)) {
      const body = { clientAttemptId: randomUUID(), choice: answer };
      given.push((await post(`/arabic/meanings/${code}/answer`, body)).json.reward);
    }
    assert.deepEqual(
      given.map((reward) => reward.xp),
      [5, 5, 5, 5, 0],
    );
    assert.deepEqual(
      given.map((reward) => reward.levelUp),
      [false, false, false, false, false],
    );
    const { xp, level } = await rewards();
    assert.deepEqual([xp.total, xp.today, level.name], [100, 100, "beginner"]);
  });

  it("counts what was done before, on its own day, and only a task done lights the streak", async () => {
    await recited(daysAgo(2), "error");
    await surahDone(daysAgo(1));
    const { xp, streak, week } = await rewards();
    assert.deepEqual([xp.total, xp.today], [20, 0]);
    assert.deepEqual(streak, { current: 1, longest: 1, activeToday: false });
    assert.equal(week.at(-3).active, false);
    const yesterday = addDays(dayOf(new Date(), "UTC"), -1);
    assert.deepEqual(week.at(-2), { date: yesterday, active: true, xp: 20 });

    // Opening the planet and trying is not enough (Osama, 17/12)
    await recited(new Date(), "uncertain");
    assert.deepEqual((await rewards()).streak, { current: 1, longest: 1, activeToday: false });
    // The first ayah accepted finishes the day's ayah task
    await recited(new Date(), "accepted");
    assert.deepEqual((await rewards()).streak, { current: 2, longest: 2, activeToday: true });
  });

  it("gives one reward when requests arrive together", async () => {
    await surahDone(new Date());
    const all = await Promise.all([rewards(), rewards(), rewards()]);
    assert.ok(all.every((view) => view.xp.total <= 20));
    assert.equal((await rewards()).xp.total, 20);
    const saved = await RewardEvent.find({ childId: child._id }).distinct("source");
    assert.deepEqual(saved.sort(), ["quran_session", "task_done"]);
    assert.equal(await RewardEvent.countDocuments({ childId: child._id }), 2);

    const answers = await Promise.all([letter("L-BA"), letter("L-BA"), letter("L-BA")]);
    assert.equal(
      answers.reduce((sum, res) => sum + res.json.reward.xp, 0),
      5,
    );
  });

  it("keeps the activity when the reward fails, and gives the reward later", async () => {
    const { create } = RewardEvent;
    RewardEvent.create = async () => {
      throw new Error("no database");
    };
    try {
      const res = await letter("L-BA");
      assert.equal(res.status, 201);
      assert.equal(res.json.reward, null);
    } finally {
      RewardEvent.create = create;
    }
    assert.equal(await ArabicAttempt.countDocuments({ childId: child._id }), 1);
    assert.equal((await rewards()).xp.total, 5);
  });

  it("writes nothing new without consent, and still shows what was earned", async () => {
    await letter("L-BA");
    await surahDone(new Date());
    await consent(child.id, "withdrawn");
    assert.equal((await rewards()).xp.total, 5);
  });

  it("is only for the child's own family", async () => {
    const url = `/children/${child.id}/rewards`;
    const stranger = await registerParent();
    const teacher = await makeStaff("teacher");
    assert.equal((await api(url)).status, 401);
    assert.equal((await api(url, { token: stranger.token })).status, 404);
    assert.equal((await api(url, { token: teacher.token })).status, 403);
    assert.equal((await api("/children/nope/rewards", { token: parent.token })).status, 400);
    // Nobody can send points
    assert.equal((await post("/rewards", { points: 100 })).status, 404);
  });

  it("opens for the child's own login, and not another child's", async () => {
    const sister = await createChild(parent.token, { name: "Sister" });
    const { code } = (await post("/child-login")).json;
    const login = await api("/auth/child-login", { method: "POST", body: { code } });
    const { token } = login.json;
    assert.equal((await api(`/children/${child.id}/rewards`, { token })).status, 200);
    assert.equal((await api(`/children/${sister.id}/rewards`, { token })).status, 403);
  });

  it("can never be changed", async () => {
    await letter("L-BA");
    const mine = { childId: child._id };
    await assert.rejects(RewardEvent.updateOne(mine, { points: 1000 }), /append-only/);
    const event = await RewardEvent.findOne(mine);
    event.points = 1000;
    await event.save().catch(() => {});
    assert.notEqual((await RewardEvent.findOne(mine)).points, 1000);
  });
});
