import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import { startTestApp, stopTestApp, api, registerParent, createChild } from "../../helpers/api.js";

import ArabicAttempt from "../../../src/features/arabic/models/ArabicAttempt.js";
import Child from "../../../src/features/children/models/Child.js";
import Content from "../../../src/features/content/models/Content.js";
import Progress from "../../../src/features/progress/models/Progress.js";
import FaithAttempt from "../../../src/features/content/models/FaithAttempt.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import RewardEvent from "../../../src/features/progress/models/RewardEvent.js";
import TaskAssignment from "../../../src/features/tasks/models/TaskAssignment.js";
import { DOMAINS } from "../../../src/shared/constants.js";
import config from "../../../src/shared/settings/env.js";
import { addDays, dayOf, startOfDay } from "../../../src/shared/days.js";

describe("parent dashboard child status", () => {
  let parent;
  let other;
  let child;

  const oid = () => new mongoose.Types.ObjectId();

  const today = () => dayOf(new Date(), config.familyTimeZone);

  const at = (offset) => startOfDay(addDays(today(), offset), config.familyTimeZone);

  before(async () => {
    await startTestApp();
    parent = await registerParent();
    other = await registerParent();
  });

  after(stopTestApp);

  beforeEach(async () => {
    await Progress.deleteMany({});
    await QuranAttempt.deleteMany({});
    await ArabicAttempt.deleteMany({});
    await FaithAttempt.deleteMany({});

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

    assert.equal(consent.status, 201);
    child = await Child.findById(made.id);
  });

  const getStatus = (id = child._id, token = parent.token) =>
    api(`/children/${id}/status`, { token });

  const lesson = (completedAt) =>
    Progress.collection.insertOne({
      childId: child._id,
      familyId: child.familyId,
      contentId: oid(),
      status: "completed",
      completedAt,
    });

  /** XP of one source, some days ago. */
  const reward = (source, key, points, offset) =>
    RewardEvent.collection.insertOne({
      childId: child._id,
      familyId: child.familyId,
      source,
      key: `${source}:${key}`,
      points,
      day: addDays(today(), offset),
      occurredAt: at(offset),
    });

  const content = (type, domain) =>
    Content.collection.insertOne({ type, domain }).then(({ insertedId }) => insertedId);

  const subject = (res, domain) => res.json.domains.find((item) => item.domain === domain);

  it("returns the rolling seven days and all five domains", async () => {
    const res = await getStatus();

    assert.equal(res.status, 200);
    assert.equal(res.json.status, "success");
    assert.equal(res.json.childId, String(child._id));
    assert.equal(res.json.totalDays, 7);
    assert.equal(res.json.from, addDays(today(), -6));
    assert.equal(res.json.to, today());

    assert.deepEqual(
      res.json.domains.map((domain) => domain.domain),
      DOMAINS,
    );
  });

  it("returns zero active days when there is no activity", async () => {
    const res = await getStatus();

    assert.equal(res.status, 200);
    assert.equal(res.json.activeDays, 0);
    assert.equal(res.json.evidenceStatus, "limited");
  });

  it("gives every planet, Quran too, an empty bar before any XP", async () => {
    const res = await getStatus();
    for (const domain of res.json.domains) {
      assert.equal(domain.status, "not_assessed");
      assert.equal(domain.xp, 0);
      assert.equal(domain.percentage, 0);
      assert.equal(domain.change, null);
      assert.equal(domain.trend, null);
    }
  });

  it("counts multiple activities on one day only once", async () => {
    await lesson(at(0));
    await lesson(at(0));
    await lesson(at(0));

    const res = await getStatus();

    assert.equal(res.json.activeDays, 1);
  });

  it("counts different active days separately", async () => {
    await lesson(at(-6));
    await lesson(at(0));

    const res = await getStatus();

    assert.equal(res.json.activeDays, 2);
  });

  it("counts Arabic steps, Faith answers and replays, but not audio that was too poor", async () => {
    const scope = { childId: child._id, familyId: child.familyId };
    await ArabicAttempt.collection.insertOne({
      ...scope,
      clientAttemptId: "heard",
      createdAt: at(-1),
    });
    await ArabicAttempt.collection.insertOne({
      ...scope,
      clientAttemptId: "poor",
      teacherDecision: "poor_audio",
      createdAt: at(-2),
    });
    await FaithAttempt.collection.insertOne({ ...scope, createdAt: at(-3) });
    await Progress.collection.insertOne({
      ...scope,
      contentId: oid(),
      status: "completed",
      completedAt: at(-20),
      replayedAt: at(-4),
    });

    const res = await getStatus();

    assert.equal(res.json.activeDays, 3);
  });

  it("excludes activity older than seven days", async () => {
    await lesson(at(-7));

    const res = await getStatus();

    assert.equal(res.json.activeDays, 0);
  });

  it("excludes future activity", async () => {
    await lesson(at(1));

    const res = await getStatus();

    assert.equal(res.json.activeDays, 0);
  });

  it("fills each planet's bar with the XP of the last seven days, and compares the seven before", async () => {
    await reward("arabic_item", "letters:L-ALIF", 5, -7);
    await reward("arabic_item", "letters:L-BA", 5, -6);
    await reward("arabic_item", "letters:L-TA", 5, 0);
    await reward("quran_ayah", "1:1", 10, 0);
    await reward("quran_session", "1", 20, -8);
    await reward("quran_session", "2", 20, -14); // older than both weeks
    await reward("faith_question", "one", 5, -1);
    await reward("faith_question", "two", 5, -9);

    const res = await getStatus();
    const view = (domain) => {
      const { xp, percentage, change, trend } = subject(res, domain);
      return [xp, percentage, change, trend];
    };
    assert.deepEqual(view("arabic"), [10, 10, 5, "improved"]);
    assert.deepEqual(view("quran"), [10, 10, -10, "declined"]);
    assert.deepEqual(view("faith"), [5, 5, 0, "steady"]);
    assert.deepEqual(view("character"), [0, 0, null, null]);
  });

  it("gives a story and a mission at home to their planet, and a placement test to none", async () => {
    const story = await Progress.collection.insertOne({
      childId: child._id,
      familyId: child.familyId,
      contentId: await content("story", "faith"),
      status: "completed",
      completedAt: at(0),
    });
    const mission = await TaskAssignment.collection.insertOne({
      childId: child._id,
      familyId: child.familyId,
      taskId: await content("task", "character"),
    });
    await reward("activity", story.insertedId, 15, 0);
    await reward("family_task", mission.insertedId, 15, 0);
    await reward("placement", "arabic", 10, 0);
    await reward("task_done", today(), 0, 0);

    const { json } = await getStatus();
    assert.deepEqual(Object.fromEntries(json.domains.map(({ domain, xp }) => [domain, xp])), {
      faith: 0,
      quran: 0,
      arabic: 0,
      character: 15,
      future_skills: 15,
    });
  });

  it("never fills a bar past the end", async () => {
    for (let ayah = 1; ayah <= 12; ayah++) await reward("quran_ayah", `2:${ayah}`, 10, 0);
    const quran = subject(await getStatus(), "quran");
    assert.equal(quran.xp, 120);
    assert.equal(quran.percentage, 100);
  });

  it("says in both languages that there was no recent activity", async () => {
    const res = await getStatus();
    assert.match(res.json.summary.en, /No recent learning activity/);
    assert.ok(res.json.summary.ar.length > 0);
  });

  it("is on track with three rewards on two days, and names the best planet and one to practise", async () => {
    await reward("quran_ayah", "1:1", 10, -3);
    await reward("quran_ayah", "1:2", 10, 0);
    await reward("arabic_item", "letters:L-BA", 5, 0);
    let { json } = await getStatus();
    assert.equal(json.evidenceStatus, "limited");
    assert.equal(
      json.summary.en,
      `${child.name} has made a start this week. Quran is shining; Arabic needs a little practice.`,
    );

    await reward("quran_ayah", "1:3", 10, 0);
    ({ json } = await getStatus());
    assert.equal(json.evidenceStatus, "sufficient");
    assert.equal(
      json.summary.en,
      `${child.name} is growing steadily. Quran is shining; Arabic needs a little practice.`,
    );
    assert.match(json.summary.ar, /الأكثر تألقًا: القرآن/);
  });

  it("rejects access from another family", async () => {
    const res = await getStatus(child._id, other.token);

    assert.equal(res.status, 404);
  });

  it("requires authentication", async () => {
    const res = await api(`/children/${child._id}/status`);

    assert.equal(res.status, 401);
  });

  it("rejects a child without active consent", async () => {
    const made = await createChild(parent.token);

    const res = await getStatus(made.id);

    assert.equal(res.status, 404);
  });

  it("rejects access to an archived child", async () => {
    await Child.collection.updateOne({ _id: child._id }, { $set: { status: "archived" } });

    const res = await getStatus();

    assert.equal(res.status, 404);
  });

  it("returns 404 for a nonexistent child", async () => {
    const res = await getStatus(oid());

    assert.equal(res.status, 404);
  });
});
