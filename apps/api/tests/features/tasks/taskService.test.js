import "../../helpers/env.js";
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import ChildReflection from "../../../src/features/children/models/ChildReflection.js";
import Child from "../../../src/features/children/models/Child.js";
import Competency from "../../../src/features/progress/models/Competency.js";
import Content from "../../../src/features/content/models/Content.js";
import EvidenceEvent from "../../../src/features/progress/models/EvidenceEvent.js";
import Family from "../../../src/features/accounts/models/Family.js";
import GrowthState from "../../../src/features/progress/models/GrowthState.js";
import TaskAssignment from "../../../src/features/tasks/models/TaskAssignment.js";
import ParentObservation from "../../../src/features/children/models/ParentObservation.js";
import { observeTask, reflectOnTask } from "../../../src/features/tasks/services/taskService.js";
import { assignTask } from "../../../src/features/tasks/services/assignTask.js";
import { listTasks } from "../../../src/features/tasks/services/listTasks.js";

process.env.JWT_SECRET ??= randomBytes(32).toString("hex");

const newId = () => new mongoose.Types.ObjectId();
let counter = 0;
let replset;

const makeChild = async (overrides = {}) => {
  const family = await Family.create({ name: "Test family", parentId: newId() });
  return Child.create({
    name: "Ahmad",
    // Eight years old: the 6-8 age band
    dateOfBirth: new Date(Date.UTC(new Date().getUTCFullYear() - 8, 0, 1)),
    familyId: family._id,
    status: "active",
    ...overrides,
  });
};

const makeCompetency = () => {
  counter += 1;
  return Competency.create({
    domain: "quran",
    code: `M-${counter}`,
    name: { ar: "كفاءة", en: "Competency" },
  });
};

// A published task. Tasks need a reviewer who is not the author.
const makeTask = (competencies, overrides = {}) => {
  counter += 1;
  return Content.create({
    title: `Task ${counter}`,
    type: "task",
    ageBand: "6-8",
    language: "ar",
    domain: "quran",
    level: 1,
    estimatedMinutes: 5,
    competencies: competencies.map((c) => c._id),
    createdBy: newId(),
    reviewedBy: newId(),
    approvedAt: new Date(),
    status: "published",
    ...overrides,
  });
};

const observation = (child, assignment, overrides = {}) => ({
  child,
  assignmentId: assignment._id,
  userId: newId(),
  status: "independent",
  ...overrides,
});

const rejectsWithStatus = (promise, statusCode) =>
  assert.rejects(promise, (err) => err.statusCode === statusCode);

describe("family loop service (FR-FAM-001 to FR-FAM-003)", () => {
  before(async () => {
    replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(replset.getUri());
    await Promise.all(
      [EvidenceEvent, GrowthState, TaskAssignment, ParentObservation, ChildReflection].map((m) =>
        m.init(),
      ),
    );
  });
  after(async () => {
    await mongoose.disconnect();
    await replset.stop();
  });
  beforeEach(async () => {
    for (const collection of Object.values(mongoose.connection.collections)) {
      await collection.deleteMany({});
    }
  });

  describe("assigning a task", () => {
    it("gives a published task for the child's age band, and says why", async () => {
      const child = await makeChild();
      const task = await makeTask([await makeCompetency()]);

      const assignment = await assignTask(child);

      assert.equal(String(assignment.taskId), String(task._id));
      assert.ok(assignment.reasonRule);
      assert.equal(String(assignment.familyId), String(child.familyId));
    });

    it("gives nothing when there is no suitable published task", async () => {
      const child = await makeChild();
      const competency = await makeCompetency();
      await makeTask([competency], { ageBand: "9-11" }); // wrong age band
      await makeTask([competency], { status: "draft" }); // not published

      assert.equal(await assignTask(child), null);
    });

    it("never gives a child more open tasks than the rules allow", async () => {
      const child = await makeChild();
      const competency = await makeCompetency();
      for (let i = 0; i < 4; i += 1) await makeTask([competency]);

      for (let i = 0; i < 3; i += 1) assert.ok(await assignTask(child));
      assert.equal(await assignTask(child), null);
      assert.equal(await TaskAssignment.countDocuments(), 3);
    });

    it("one completed lesson leads to one task", async () => {
      const child = await makeChild();
      const competency = await makeCompetency();
      await makeTask([competency]);
      await makeTask([competency]);
      const sourceProgressId = newId();

      assert.ok(await assignTask(child, { sourceProgressId }));
      assert.equal(await assignTask(child, { sourceProgressId }), null);
      assert.equal(await TaskAssignment.countDocuments(), 1);
    });
  });

  describe("observing a task", () => {
    const setup = async () => {
      const child = await makeChild();
      const competency = await makeCompetency();
      await makeTask([competency]);
      const assignment = await assignTask(child);
      return { child, competency, assignment };
    };

    it("saves the observation, completes the task and records evidence together", async () => {
      const { child, competency, assignment } = await setup();

      const result = await observeTask(observation(child, assignment));

      assert.equal(result.duplicate, false);
      assert.equal(result.evidence.length, 1);
      assert.equal(await ParentObservation.countDocuments(), 1);
      const saved = await TaskAssignment.findById(assignment._id);
      assert.ok(saved.completedAt);
      const state = await GrowthState.findOne({
        childId: child._id,
        competencyId: competency._id,
      });
      assert.equal(state.status, "assessed");
    });

    it("not observed completes the task but records no evidence", async () => {
      const { child, assignment } = await setup();

      const result = await observeTask(observation(child, assignment, { status: "not_observed" }));

      assert.deepEqual(result.evidence, []);
      assert.equal(await EvidenceEvent.countDocuments(), 0);
      assert.ok((await TaskAssignment.findById(assignment._id)).completedAt);
    });

    it("refuses a second observation of the same task", async () => {
      const { child, assignment } = await setup();
      await observeTask(observation(child, assignment));

      await rejectsWithStatus(observeTask(observation(child, assignment)), 409);
      assert.equal(await ParentObservation.countDocuments(), 1);
    });

    it("a repeated request with the same clientObservationId saves only once", async () => {
      const { child, assignment } = await setup();
      const input = observation(child, assignment, { clientObservationId: "phone-retry-1" });

      const first = await observeTask(input);
      const second = await observeTask(input);

      assert.equal(first.duplicate, false);
      assert.equal(second.duplicate, true);
      assert.equal(String(second.observation._id), String(first.observation._id));
      assert.equal(await ParentObservation.countDocuments(), 1);
      assert.equal(await EvidenceEvent.countDocuments(), 1);
    });

    it("two requests at the same moment save only one observation", async () => {
      const { child, assignment } = await setup();
      const input = observation(child, assignment, { clientObservationId: "race-1" });

      const results = await Promise.allSettled([observeTask(input), observeTask(input)]);

      assert.equal(results.filter((r) => r.status === "fulfilled").length >= 1, true);
      assert.equal(await ParentObservation.countDocuments(), 1);
      assert.equal(await EvidenceEvent.countDocuments(), 1);
    });

    it("refuses an expired task", async () => {
      const { child, assignment } = await setup();
      await TaskAssignment.collection.updateOne(
        { _id: assignment._id },
        { $set: { expiresAt: new Date(Date.now() - 1000) } },
      );

      await rejectsWithStatus(observeTask(observation(child, assignment)), 409);
      assert.equal(await ParentObservation.countDocuments(), 0);
    });

    it("cannot observe a task of another family: it is not found", async () => {
      const { assignment } = await setup();
      const stranger = await makeChild();

      await rejectsWithStatus(observeTask(observation(stranger, assignment)), 404);
      assert.equal(await ParentObservation.countDocuments(), 0);
    });

    it("an evidence failure undoes the whole observation", async () => {
      const { child, assignment } = await setup();
      // A broken task id makes the evidence step fail after the observation was saved
      await TaskAssignment.collection.updateOne(
        { _id: assignment._id },
        { $set: { taskId: "not-an-object-id" } },
      );

      await assert.rejects(observeTask(observation(child, assignment)));
      assert.equal(await ParentObservation.countDocuments(), 0);
      assert.equal((await TaskAssignment.findById(assignment._id).lean()).completedAt, undefined);
    });
  });

  describe("reflecting on a task", () => {
    const assigned = async () => {
      const child = await makeChild();
      await makeTask([await makeCompetency()]);
      return { child, assignment: await assignTask(child) };
    };
    const reflection = (child, assignment, choice) => ({
      child,
      assignmentId: assignment._id,
      choice,
    });

    it("saves the child's choice, and it is never evidence", async () => {
      const { child, assignment } = await assigned();

      const result = await reflectOnTask(reflection(child, assignment, "proud"));

      assert.equal(result.duplicate, false);
      assert.equal(result.reflection.choice, "proud");
      assert.equal(await ChildReflection.countDocuments(), 1);
      assert.equal(await EvidenceEvent.countDocuments(), 0);
    });

    it("the same choice again returns the first reflection and saves nothing more", async () => {
      const { child, assignment } = await assigned();

      const first = await reflectOnTask(reflection(child, assignment, "proud"));
      const again = await reflectOnTask(reflection(child, assignment, "proud"));

      assert.equal(again.duplicate, true);
      assert.equal(String(again.reflection._id), String(first.reflection._id));
      assert.equal(await ChildReflection.countDocuments(), 1);
    });

    it("a different choice for the same task is refused", async () => {
      const { child, assignment } = await assigned();
      await reflectOnTask(reflection(child, assignment, "proud"));

      await rejectsWithStatus(reflectOnTask(reflection(child, assignment, "was_hard")), 409);
      assert.equal(await ChildReflection.countDocuments(), 1);
    });

    it("two requests at the same moment save only one reflection", async () => {
      const { child, assignment } = await assigned();

      const results = await Promise.allSettled([
        reflectOnTask(reflection(child, assignment, "proud")),
        reflectOnTask(reflection(child, assignment, "proud")),
      ]);

      assert.equal(
        results.every((r) => r.status === "fulfilled"),
        true,
      );
      assert.equal(await ChildReflection.countDocuments(), 1);
    });

    it("refuses a new reflection on an expired task, but still answers a repeat", async () => {
      const { child, assignment } = await assigned();
      await TaskAssignment.collection.updateOne(
        { _id: assignment._id },
        { $set: { expiresAt: new Date(Date.now() - 1000) } },
      );
      await rejectsWithStatus(reflectOnTask(reflection(child, assignment, "proud")), 409);

      await ChildReflection.create({
        familyId: child.familyId,
        childId: child._id,
        assignmentId: assignment._id,
        choice: "proud",
      });
      const again = await reflectOnTask(reflection(child, assignment, "proud"));
      assert.equal(again.duplicate, true);
    });
  });

  describe("listing tasks", () => {
    it("shows each task with its status, observation and reflection", async () => {
      const child = await makeChild();
      await makeTask([await makeCompetency()]);
      const assignment = await assignTask(child);

      let [item] = await listTasks(child);
      assert.equal(item.status, "pending");
      assert.equal(item.observation, null);

      await observeTask(observation(child, assignment, { status: "reminder", note: "Good try" }));
      await reflectOnTask({ child, assignmentId: assignment._id, choice: "was_hard" });

      [item] = await listTasks(child);
      assert.equal(item.status, "completed");
      assert.deepEqual(item.observation, {
        status: "reminder",
        note: "Good try",
        additionalNote: null,
        additionalNoteAt: null,
      });
      assert.deepEqual(item.reflection, { choice: "was_hard" });
      assert.ok(item.task.title);
    });

    it("does not show another family's tasks", async () => {
      const child = await makeChild();
      await makeTask([await makeCompetency()]);
      await assignTask(child);
      const stranger = await makeChild();

      assert.deepEqual(await listTasks(stranger), []);
    });
  });
});
