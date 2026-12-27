import TaskAssignment from "../../../src/features/tasks/models/TaskAssignment.js";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Child from "../../../src/features/children/models/Child.js";
import Competency from "../../../src/features/progress/models/Competency.js";
import Content from "../../../src/features/content/models/Content.js";
import EvidenceEvent from "../../../src/features/progress/models/EvidenceEvent.js";
import { assignTask } from "../../../src/features/tasks/services/taskService.js";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";

const newId = () => new mongoose.Types.ObjectId();

describe("family loop endpoints (FR-FAM-001 to FR-FAM-003, API-005)", () => {
  let owner;
  let other;
  let child;
  let competency;
  let first;
  let second;

  const tasks = (token, id = child._id) => api(`/children/${id}/tasks`, { token });
  const observe = (token, assignmentId, body, id = child._id) =>
    api(`/children/${id}/tasks/${assignmentId}/observe`, { method: "POST", token, body });
  const reflect = (token, assignmentId, body, id = child._id) =>
    api(`/children/${id}/tasks/${assignmentId}/reflect`, { method: "POST", token, body });

  const makeTask = (title) =>
    Content.create({
      title,
      type: "task",
      ageBand: "9-11", // createChild makes a nine-year-old
      language: "ar",
      domain: "quran",
      level: 1,
      estimatedMinutes: 5,
      competencies: [competency._id],
      createdBy: newId(),
      reviewedBy: newId(),
      approvedAt: new Date(),
      status: "published",
    });

  before(async () => {
    await startTestApp();
    owner = await registerParent();
    other = await registerParent();

    child = await createChild(owner.token);
    const granted = await api("/consents", {
      method: "POST",
      token: owner.token,
      body: { childId: child._id, status: "granted", policyVersion: "v1" },
    });
    assert.equal(granted.status, 201);

    competency = await Competency.create({
      domain: "quran",
      code: "FL-1",
      name: { ar: "أ", en: "One" },
    });
    await makeTask("Read together");
    await makeTask("Say it at dinner");

    // Tasks are assigned by the system, so the test does it directly
    const childDoc = await Child.findById(child._id);
    first = await assignTask(childDoc);
    second = await assignTask(childDoc);
    assert.ok(first && second);
  });
  after(stopTestApp);

  it("needs a signed-in parent", async () => {
    assert.equal((await tasks(undefined)).status, 401);
    assert.equal((await observe(undefined, first._id, { status: "independent" })).status, 401);
    const staff = await makeStaff("content_admin");
    assert.equal((await tasks(staff.token)).status, 403);
  });

  it("lists the child's tasks with their status", async () => {
    const res = await tasks(owner.token);
    assert.equal(res.status, 200);
    assert.equal(res.json.count, 2);
    for (const task of res.json.tasks) {
      assert.equal(task.status, "pending");
      assert.ok(task.task.title);
      assert.equal(task.observation, null);
    }
  });

  it("records an observation, and the Growth Map shows it as evidence", async () => {
    const res = await observe(owner.token, first._id, {
      status: "independent",
      note: "Did it alone",
      clientObservationId: "retry-1",
    });
    assert.equal(res.status, 201);
    assert.equal(res.json.duplicate, false);
    assert.equal(res.json.evidenceRecorded, 1);
    assert.equal(res.json.observation.note, "Did it alone");

    const growth = await api(`/children/${child._id}/growth`, { token: owner.token });
    const quran = growth.json.domains.find((d) => d.domain === "quran");
    assert.equal(quran.status, "assessed");
    assert.equal(growth.json.recentEvidence[0].sourceType, "observation");
    assert.equal(growth.json.recentEvidence[0].result, "met");
  });

  it("a repeated request with the same clientObservationId is answered, not saved twice", async () => {
    const res = await observe(owner.token, first._id, {
      status: "independent",
      clientObservationId: "retry-1",
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.duplicate, true);
    assert.equal(await EvidenceEvent.countDocuments({ sourceType: "observation" }), 1);
  });

  it("refuses a second observation of the same task", async () => {
    const res = await observe(owner.token, first._id, { status: "reminder" });
    assert.equal(res.status, 409);
  });

  it("not observed completes the task and adds no evidence", async () => {
    const before = await EvidenceEvent.countDocuments();
    const res = await observe(owner.token, second._id, { status: "not_observed" });
    assert.equal(res.status, 201);
    assert.equal(res.json.evidenceRecorded, 0);
    assert.equal(await EvidenceEvent.countDocuments(), before);
  });

  it("saves the child's reflection once", async () => {
    const res = await reflect(owner.token, first._id, { choice: "proud" });
    assert.equal(res.status, 201);
    assert.equal(res.json.duplicate, false);
    assert.equal(res.json.reflection.choice, "proud");

    // The same choice again is a safe retry; a different one is refused
    const again = await reflect(owner.token, first._id, { choice: "proud" });
    assert.equal(again.status, 200);
    assert.equal(again.json.duplicate, true);
    assert.equal(again.json.reflection.id, res.json.reflection.id);
    assert.equal((await reflect(owner.token, first._id, { choice: "want_more" })).status, 409);

    const list = await tasks(owner.token);
    const item = list.json.tasks.find((m) => m.id === String(first._id));
    assert.equal(item.status, "completed");
    assert.equal(item.reflection.choice, "proud");
  });

  it("refuses bad input with a 400", async () => {
    const cases = [
      [observe, { status: "perfect" }],
      [observe, {}],
      [observe, { status: "independent", note: "x".repeat(501) }],
      [observe, { status: "independent", childId: String(child._id) }],
      [observe, { status: "independent", weight: 1 }],
      [reflect, { choice: "I hate it" }],
      [reflect, { choice: "proud", comment: "fun" }],
    ];
    for (const [call, body] of cases) {
      assert.equal((await call(owner.token, second._id, body)).status, 400, JSON.stringify(body));
    }
    assert.equal((await observe(owner.token, "not-an-id", { status: "independent" })).status, 400);
  });

  it("another family cannot see or change the tasks, and the attempt is audited", async () => {
    const attempts = [
      tasks(other.token),
      observe(other.token, second._id, { status: "independent" }),
      reflect(other.token, second._id, { choice: "proud" }),
    ];
    for (const res of await Promise.all(attempts)) assert.equal(res.status, 404);

    const denied = await AuditEvent.countDocuments({
      action: "access.denied",
      targetId: child._id,
    });
    assert.equal(denied, 3);
  });

  it("a parent cannot use another family's task id on their own child", async () => {
    const otherChild = await createChild(other.token);
    const res = await observe(other.token, second._id, { status: "independent" }, otherChild._id);
    assert.equal(res.status, 404);
  });

  it("filters assignments by the selected calendar week", async () => {
    const { weekOf, weekRange } = await import("../../../src/shared/weeks.js");

    const selectedWeek = weekOf("2026-11-18");
    const range = weekRange(selectedWeek.from);

    const assignments = [];

    try {
      for (const assignedAt of [
        new Date(range.from.getTime() - 1),
        range.from,
        new Date(range.to.getTime() - 1),
        range.to,
      ]) {
        assignments.push(
          await TaskAssignment.create({
            familyId: first.familyId,
            childId: child._id,
            taskId: first.taskId,
            assignedAt,
          }),
        );
      }

      const res = await api(`/children/${child._id}/tasks?week=2026-11-18`, { token: owner.token });

      assert.equal(res.status, 200);
      assert.equal(res.json.count, 2);

      assert.deepEqual(
        res.json.tasks.map((task) => task.id),
        [String(assignments[2]._id), String(assignments[1]._id)],
      );

      const equivalent = await api(`/tasks?childId=${child._id}&week=${selectedWeek.from}`, {
        token: owner.token,
      });

      assert.equal(equivalent.status, 200);
      assert.deepEqual(equivalent.json.tasks, res.json.tasks);
    } finally {
      await TaskAssignment.deleteMany({
        _id: { $in: assignments.map((assignment) => assignment._id) },
      });
    }
  });

  it("returns an empty list for a week without assignments", async () => {
    const res = await api(`/children/${child._id}/tasks?week=2020-01-05`, { token: owner.token });

    assert.equal(res.status, 200);
    assert.equal(res.json.count, 0);
    assert.deepEqual(res.json.tasks, []);
  });

  it("rejects invalid week dates on both task endpoints", async () => {
    for (const week of ["invalid", "2026-02-30", "2026-13-01"]) {
      const childRes = await api(`/children/${child._id}/tasks?week=${week}`, {
        token: owner.token,
      });

      const familyRes = await api(`/tasks?childId=${child._id}&week=${week}`, {
        token: owner.token,
      });

      assert.equal(childRes.status, 400);
      assert.equal(familyRes.status, 400);
    }
  });

  it("protects weekly tasks from cross-family access", async () => {
    const res = await api(`/children/${child._id}/tasks?week=2026-11-15`, { token: other.token });

    assert.equal(res.status, 404);

    const equivalent = await api(`/tasks?childId=${child._id}&week=2026-11-15`, {
      token: other.token,
    });

    assert.equal(equivalent.status, 404);
  });

  it("preserves the existing unfiltered task list", async () => {
    const res = await tasks(owner.token);

    assert.equal(res.status, 200);
    assert.equal(res.json.count, 2);
  });
});
