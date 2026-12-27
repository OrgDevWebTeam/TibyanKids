import "../../helpers/env.js";
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Child from "../../../src/features/children/models/Child.js";
import Competency from "../../../src/features/progress/models/Competency.js";
import Content from "../../../src/features/content/models/Content.js";
import Family from "../../../src/features/accounts/models/Family.js";
import TaskAssignment from "../../../src/features/tasks/models/TaskAssignment.js";
import Progress from "../../../src/features/progress/models/Progress.js";
import StoryTask from "../../../src/features/tasks/models/StoryTask.js";
import { assignmentStatus } from "../../../src/features/tasks/services/familyLoopRules.js";
import { STORY_LINK_REASON } from "../../../src/features/tasks/services/assignTask.js";
import { listTasks } from "../../../src/features/tasks/services/listTasks.js";
import { connectTestDb, clearTestDb, disconnectTestDb } from "../../helpers/db.js";

const newId = () => new mongoose.Types.ObjectId();
let counter = 0;

const makeChild = async () => {
  const family = await Family.create({ name: "Test family", parentId: newId() });
  return Child.create({
    name: "Ahmad",
    dateOfBirth: new Date(Date.UTC(new Date().getUTCFullYear() - 8, 0, 1)), // the 6-8 age band
    familyId: family._id,
    status: "active",
  });
};

const makeContent = (type, competency, overrides = {}) => {
  counter += 1;
  return Content.create({
    title: `${type} ${counter}`,
    type,
    ageBand: "6-8",
    language: "ar",
    domain: "character",
    level: 1,
    estimatedMinutes: 5,
    competencies: [competency._id],
    createdBy: newId(),
    status: "published",
    ...(type === "task" ? { reviewedBy: newId(), approvedAt: new Date() } : {}),
    ...overrides,
  });
};

const link = (story, task, overrides = {}) =>
  StoryTask.create({
    storyId: story._id,
    taskId: task._id,
    outcomes: ["The child can explain why telling the truth matters"],
    createdBy: newId(),
    status: "published",
    ...overrides,
  });

const complete = (child, content) =>
  Progress.create({
    familyId: child.familyId,
    childId: child._id,
    contentId: content._id,
    status: "completed",
    score: 90,
  });

describe("a completed story gives the task its package links (FR-FAM-001, FR-STORY-001)", () => {
  let competency;
  let child;
  let story;
  // Two tasks. Without a link, the rules choose "plain": it has the lower level, so it ranks first.
  let linked;
  let plain;

  before(async () => {
    await connectTestDb();
    await Promise.all([TaskAssignment.init(), StoryTask.init()]);
  });
  after(disconnectTestDb);
  beforeEach(async () => {
    await clearTestDb();
    competency = await Competency.create({
      domain: "character",
      code: "HONESTY",
      name: { ar: "الصدق", en: "Honesty" },
    });
    child = await makeChild();
    story = await makeContent("story", competency);
    linked = await makeContent("task", competency, { level: 3, estimatedMinutes: 9 });
    plain = await makeContent("task", competency, { level: 1, estimatedMinutes: 5 });
  });

  const assignments = () => TaskAssignment.find({ childId: child._id });

  it("without a package, the rules choose the task (so the tests below prove something)", async () => {
    await complete(child, story);

    const [assignment] = await assignments();
    assert.equal(String(assignment.taskId), String(plain._id));
    assert.notEqual(assignment.reasonRule, STORY_LINK_REASON);
  });

  it("with a published package, the story's own task is given, and says why", async () => {
    await link(story, linked);

    const progress = await complete(child, story);

    const all = await assignments();
    assert.equal(all.length, 1);
    assert.equal(String(all[0].taskId), String(linked._id));
    assert.equal(all[0].reasonRule, STORY_LINK_REASON);
    assert.equal(String(all[0].sourceProgressId), String(progress._id));
  });

  it("a package that is still a draft does not count", async () => {
    await link(story, linked, { status: "draft" });
    await complete(child, story);

    const [assignment] = await assignments();
    assert.equal(String(assignment.taskId), String(plain._id));
  });

  it("falls back to the rules when the linked task no longer suits the child", async () => {
    await link(story, linked);
    await Content.updateOne({ _id: linked._id }, { $set: { status: "archived" } });
    await complete(child, story);
    assert.equal(String((await assignments())[0].taskId), String(plain._id));

    await TaskAssignment.deleteMany({});
    await Progress.deleteMany({});
    await Content.updateOne(
      { _id: linked._id },
      { $set: { status: "published", ageBand: "9-11" } },
    );
    await complete(child, story);
    assert.equal(String((await assignments())[0].taskId), String(plain._id));
  });

  it("a lesson never uses a package, only a story does", async () => {
    await link(story, linked);
    const lesson = await makeContent("lesson", competency);

    await complete(child, lesson);

    const [assignment] = await assignments();
    assert.equal(String(assignment.taskId), String(plain._id));
    assert.notEqual(assignment.reasonRule, STORY_LINK_REASON);
  });

  it("comes even to a child with the most tasks open, and stays while the story is live", async () => {
    await link(story, linked);
    for (let i = 0; i < 3; i += 1) {
      const other = await makeContent("task", competency);
      await TaskAssignment.create({
        familyId: child.familyId,
        childId: child._id,
        taskId: other._id,
      });
    }

    await complete(child, story);

    const [own] = await TaskAssignment.find({ taskId: linked._id });
    assert.equal(String(own.storyRoot), String(story._id));
    const inAYear = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    assert.equal(assignmentStatus(own, inAYear), "pending");

    const listed = async () => (await listTasks(child)).some(({ id }) => id.equals(own._id));
    assert.equal(await listed(), true);
    await Content.updateOne({ _id: story._id }, { $set: { hidden: true } });
    assert.equal(await listed(), false);
    await Content.updateOne({ _id: story._id }, { $set: { hidden: false } });
    assert.equal(await listed(), true);
    await Content.updateOne({ _id: story._id }, { $set: { status: "archived" } });
    assert.equal(await listed(), false);
  });

  it("is never chosen by the rules without its story", async () => {
    await link(story, linked);
    await Content.deleteOne({ _id: plain._id });
    await complete(child, await makeContent("lesson", competency));
    assert.equal(await TaskAssignment.countDocuments({ childId: child._id }), 0);
  });

  it("the same task is not given twice while it is still open", async () => {
    await link(story, linked);
    await TaskAssignment.create({
      familyId: child.familyId,
      childId: child._id,
      taskId: linked._id,
    });

    await complete(child, story);

    assert.equal(await TaskAssignment.countDocuments({ taskId: linked._id }), 1);
  });

  it("saving the same completed story again does not give a second task", async () => {
    await link(story, linked);
    const progress = await complete(child, story);

    progress.score = 95;
    await progress.save();

    assert.equal(await TaskAssignment.countDocuments({ childId: child._id }), 1);
  });

  it("a failure while linking never fails the child's progress", async () => {
    await link(story, linked);
    const original = StoryTask.findOne;
    const logged = [];
    const originalLog = console.error;
    console.error = (message) => logged.push(String(message));
    StoryTask.findOne = () => {
      throw new Error("the database is down");
    };
    let progress;
    try {
      progress = await complete(child, story);
    } finally {
      StoryTask.findOne = original;
      console.error = originalLog;
    }

    assert.ok(await Progress.findById(progress._id));
    assert.equal(await TaskAssignment.countDocuments(), 0);
    assert.ok(logged.some((line) => line.includes("Task assignment failed")));
  });
});
