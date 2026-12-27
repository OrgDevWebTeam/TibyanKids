import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Competency from "../../../src/features/progress/models/Competency.js";
import Content from "../../../src/features/content/models/Content.js";
import Progress from "../../../src/features/progress/models/Progress.js";
import TaskAssignment from "../../../src/features/tasks/models/TaskAssignment.js";
import { startTestApp, stopTestApp, api, registerParent, createChild } from "../../helpers/api.js";

const newId = () => new mongoose.Types.ObjectId();

describe("the task after a planet's lesson (FR-FAM-001)", () => {
  let owner;
  let child;
  let competency;

  const afterPlanet = (domain, token = owner.token, id = child._id) =>
    api(`/children/${id}/tasks/after-planet`, { method: "POST", token, body: { domain } });
  const done = (assignmentId) =>
    api(`/children/${child._id}/tasks/${assignmentId}/observe`, {
      method: "POST",
      token: owner.token,
      body: { status: "independent" },
    });
  const makeContent = (title, domain, more = {}) =>
    Content.create({
      title,
      type: "task",
      ageBand: "9-11", // createChild makes a nine-year-old
      language: "ar",
      domain,
      level: 1,
      estimatedMinutes: 5,
      competencies: [competency._id],
      createdBy: newId(),
      reviewedBy: newId(),
      approvedAt: new Date(),
      status: "published",
      ...more,
    });

  before(async () => {
    await startTestApp();
    owner = await registerParent();
    child = await createChild(owner.token);
    const granted = await api("/consents", {
      method: "POST",
      token: owner.token,
      body: { childId: child._id, status: "granted", policyVersion: "v1" },
    });
    assert.equal(granted.status, 201);
    competency = await Competency.create({
      domain: "arabic",
      code: "PT-1",
      name: { ar: "أ", en: "One" },
    });
  });
  after(stopTestApp);
  beforeEach(async () => {
    await Promise.all([
      Content.deleteMany({}),
      TaskAssignment.deleteMany({}),
      Progress.deleteMany({}),
    ]);
  });

  it("gives a task of the planet's domain, as the tasks list shows it", async () => {
    await makeContent("Pray together", "faith");
    await makeContent("Write your name", "arabic");

    const res = await afterPlanet("arabic");
    assert.equal(res.status, 200);
    assert.equal(res.json.task.task.title, "Write your name");
    assert.equal(res.json.task.task.domain, "arabic");
    assert.equal(res.json.task.childDoneAt, null);

    const list = await api(`/children/${child._id}/tasks`, { token: owner.token });
    assert.deepEqual(list.json.tasks, [res.json.task]);
  });

  it("brings the same task back until the parent confirms it, then gives another", async () => {
    await makeContent("Write your name", "arabic");
    await makeContent("Read a sign", "arabic");

    const first = (await afterPlanet("arabic")).json.task;
    assert.equal((await afterPlanet("arabic")).json.task.id, first.id);
    assert.equal(await TaskAssignment.countDocuments(), 1);

    assert.equal((await done(first.id)).status, 201);
    const next = (await afterPlanet("arabic")).json.task;
    assert.notEqual(next.task.id, first.task.id);
  });

  it("gives one task to two requests at once", async () => {
    await makeContent("Write your name", "arabic");
    await makeContent("Read a sign", "arabic");

    const [a, b] = await Promise.all([afterPlanet("arabic"), afterPlanet("arabic")]);
    assert.equal(a.json.task.id, b.json.task.id);
    assert.equal(await TaskAssignment.countDocuments(), 1);
  });

  it("answers null with no task of that planet, and with three tasks already open", async () => {
    await makeContent("Pray together", "faith");
    assert.deepEqual((await afterPlanet("arabic")).json, { status: "success", task: null });
    assert.equal(await TaskAssignment.countDocuments(), 0);

    await makeContent("Write your name", "arabic");
    const other = await makeContent("Listen together", "quran");
    for (let i = 0; i < 3; i += 1)
      await TaskAssignment.create({
        familyId: child.familyId,
        childId: child._id,
        taskId: other._id,
      });
    assert.equal((await afterPlanet("arabic")).json.task, null);
  });

  it("does not bring back an expired task or one that was taken down", async () => {
    const task = await makeContent("Write your name", "arabic");
    await TaskAssignment.create({
      familyId: child.familyId,
      childId: child._id,
      taskId: task._id,
      expiresAt: new Date(Date.now() - 1000),
    });
    const again = (await afterPlanet("arabic")).json.task;
    assert.equal(again.status, "pending");

    await Content.updateOne({ _id: task._id }, { status: "archived" });
    assert.equal((await afterPlanet("arabic")).json.task, null);
  });

  it("a finished lesson gives a task of its own domain first, else any suitable one", async () => {
    const finish = async (domain) => {
      const lesson = await makeContent(`A ${domain} lesson`, domain, { type: "lesson" });
      await Progress.create({
        familyId: child.familyId,
        childId: child._id,
        contentId: lesson._id,
        status: "completed",
      });
      const last = await TaskAssignment.findOne().sort({ assignedAt: -1 }).lean();
      return (await Content.findById(last.taskId).lean()).domain;
    };
    await makeContent("Return something", "character", { estimatedMinutes: 1 });
    await makeContent("Pray together", "faith", { estimatedMinutes: 10 });

    assert.equal(await finish("faith"), "faith");
    assert.equal(await finish("future_skills"), "character");
  });

  it("a second lesson brings the open task back instead of giving another", async () => {
    await makeContent("Pray together", "faith");
    await makeContent("Thank someone", "faith");
    const finish = async (title) => {
      const lesson = await makeContent(title, "faith", { type: "lesson" });
      await Progress.create({
        familyId: child.familyId,
        childId: child._id,
        contentId: lesson._id,
        status: "completed",
      });
      return (await afterPlanet("faith")).json.task;
    };

    const first = await finish("Lesson one");
    assert.equal((await finish("Lesson two")).id, first.id);
    assert.equal(await TaskAssignment.countDocuments(), 1);

    assert.equal((await done(first.id)).status, 201);
    assert.notEqual((await finish("Lesson three")).task.id, first.task.id);
  });

  it("refuses another domain, a missing login and another family", async () => {
    assert.equal((await afterPlanet("future_skills")).status, 400);
    assert.equal((await afterPlanet(undefined)).status, 400);
    const other = await registerParent();
    assert.equal((await afterPlanet("arabic", other.token)).status, 404);
    const anonymous = await api(`/children/${child._id}/tasks/after-planet`, {
      method: "POST",
      body: { domain: "arabic" },
    });
    assert.equal(anonymous.status, 401);
  });
});
