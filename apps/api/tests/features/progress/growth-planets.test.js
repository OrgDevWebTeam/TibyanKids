// The Growth Map from what the child did on the planets, with no competency in the database at all
// (src/features/progress/services/planetPractice.js), and its history from the day the child was added.
import { randomUUID } from "node:crypto";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestApp, stopTestApp, api, registerParent, createChild } from "../../helpers/api.js";

const { default: ArabicAttempt } =
  await import("../../../src/features/arabic/models/ArabicAttempt.js");
const { default: Child } = await import("../../../src/features/children/models/Child.js");
const { default: Content } = await import("../../../src/features/content/models/Content.js");
const { default: FaithAttempt } =
  await import("../../../src/features/content/models/FaithAttempt.js");
const { default: ParentObservation } =
  await import("../../../src/features/children/models/ParentObservation.js");
const { default: PlanetTime } = await import("../../../src/features/progress/models/PlanetTime.js");
const { default: Progress } = await import("../../../src/features/progress/models/Progress.js");
const { default: TaskAssignment } =
  await import("../../../src/features/tasks/models/TaskAssignment.js");

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days) => new Date(Date.now() - days * DAY);
const newId = () => new mongoose.Types.ObjectId();

describe("growth from the planets", () => {
  let parent;
  let child;
  let scope;

  const growth = async (id = child._id) => {
    const res = await api(`/children/${id}/growth`, { token: parent.token });
    assert.equal(res.status, 200);
    return res.json;
  };
  const domain = (point, name) => point.domains.find((item) => item.domain === name);
  const content = (type, name) =>
    Content.create({
      title: `A ${type}`,
      description: `About the ${type}`,
      type,
      ageBand: "9-11",
      language: "ar",
      domain: name,
      level: 1,
      estimatedMinutes: 8,
      createdBy: newId(),
      status: "draft",
    });

  before(async () => {
    await startTestApp();
    parent = await registerParent();
    child = await createChild(parent.token);
    await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child._id, status: "granted", policyVersion: "v1" },
    });
    // Added 4 days ago
    await Child.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(String(child._id)) },
      { $set: { createdAt: daysAgo(4) } },
    );
    scope = { familyId: parent.familyId, childId: child._id };
  });
  after(stopTestApp);

  it("starts empty on the day the child was added and ends today", async () => {
    const json = await growth();
    assert.equal(json.step, "day");
    assert.equal(json.history.length, 5);
    assert.equal(json.from, json.createdOn);
    for (const item of json.domains) assert.equal(item.status, "not_assessed");
  });

  it("shows Arabic answers, dated when the child gave them", async () => {
    for (const days of [3, 3, 1]) {
      await ArabicAttempt.create({
        ...scope,
        stage: "questions",
        itemCode: "Q-HEAR-BA",
        clientAttemptId: randomUUID(),
        correct: true,
        createdAt: daysAgo(days),
      });
    }
    const json = await growth();
    const arabic = domain(json, "arabic");
    assert.equal(arabic.level, 4);
    assert.deepEqual(arabic.evidenceBySource, { assessment: 0, activity: 3, observation: 0 });
    assert.equal(arabic.summary.en, "Most letters and words come out right.");
    assert.deepEqual(arabic.counts, { readingSessions: 2, newLetters: 0 });
    assert.equal(arabic.assessedCompetencies, 0);
    assert.deepEqual(
      json.history.map((point) => domain(point, "arabic").level),
      [null, 3, 3, 4, 4],
    );
    // Worked out from the answers: a minute for each one on its own
    assert.deepEqual(
      json.history.map((point) => domain(point, "arabic").minutes),
      [0, 1, 0, 1, 0],
    );
  });

  it("shows the time the app counted, before the estimate, and says where it is heading", async () => {
    const days = (await growth()).history.map((point) => point.from);
    const time = (day, planet, seconds) =>
      PlanetTime.create({ ...scope, planet, day, seconds, seenAt: new Date() });
    await time(days[3], "arabic", 600);
    await time(days[4], "arabic", 900);
    await time(days[4], "story", 300);
    const json = await growth();
    const minutes = (name) => json.history.map((point) => domain(point, name).minutes);
    assert.deepEqual(minutes("arabic"), [0, 1, 0, 10, 15]);
    assert.deepEqual(minutes("future_skills"), [0, 0, 0, 0, 5]);
    assert.match(json.narrative.en, /^Steady climb since \d+ \w+ — Arabic gets the most time\.$/);
  });

  it("names the letter the child last picked wrong", async () => {
    await ArabicAttempt.create({
      ...scope,
      stage: "questions",
      itemCode: "Q-HEAR-THA",
      clientAttemptId: randomUUID(),
      correct: false,
    });
    const arabic = domain(await growth(), "arabic");
    assert.equal(arabic.summary.en, "Hearing ث still wobbles.");
  });

  it("shows a Faith lesson once: its answers, not its end as well", async () => {
    const lesson = await content("lesson", "faith");
    await FaithAttempt.create({
      ...scope,
      contentId: lesson._id,
      clientAttemptId: randomUUID(),
      code: "q1",
      choice: "a",
      correct: true,
      planet: "faith",
    });
    await Progress.create({ ...scope, contentId: lesson._id, status: "completed" });
    const faith = domain(await growth(), "faith");
    assert.equal(faith.evidenceCount, 1);
    assert.equal(faith.level, 2);
  });

  it("shows a finished story and a home task the parent saw", async () => {
    const story = await content("story", "future_skills");
    await Progress.create({ ...scope, contentId: story._id, status: "completed" });
    const task = await content("task", "character");
    const assignment = newId();
    await TaskAssignment.collection.insertOne({ _id: assignment, taskId: task._id });
    await ParentObservation.create({
      ...scope,
      assignmentId: assignment,
      observedBy: newId(),
      status: "independent",
    });
    const json = await growth();
    assert.equal(domain(json, "future_skills").evidenceBySource.activity, 1);
    assert.equal(domain(json, "character").evidenceBySource.observation, 1);
    assert.deepEqual(domain(json, "character").counts, { observations: 1, storyDecisions: 0 });
    assert.deepEqual(domain(json, "future_skills").counts, { challenges: 1, projects: 0 });
    assert.equal(domain(json.history.at(-1), "character").status, "assessed");
  });

  it("keeps a sister's work out", async () => {
    const sister = await createChild(parent.token, { name: "Sister" });
    for (const item of (await growth(sister._id)).domains) assert.equal(item.evidenceCount, 0);
  });
});
