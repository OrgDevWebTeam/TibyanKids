import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Child from "../../../src/features/children/models/Child.js";
import Competency from "../../../src/features/progress/models/Competency.js";
import Content from "../../../src/features/content/models/Content.js";
import TaskAssignment from "../../../src/features/tasks/models/TaskAssignment.js";
import ParentObservation from "../../../src/features/children/models/ParentObservation.js";
import {
  startTestApp,
  stopTestApp,
  api,
  apiRaw,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";

const PATH = "/admin/observations";
const newId = () => new mongoose.Types.ObjectId();

describe("platform admin parent observations", () => {
  let admin;
  let parent;
  let otherParent;
  let child;
  let otherChild;
  let task;
  let firstObservation;
  let secondObservation;
  let thirdObservation;
  let pendingAssignment;
  let forbiddenStaff;

  async function activeChild(owner, name) {
    const created = await createChild(owner.token, { name });

    const granted = await api("/consents", {
      method: "POST",
      token: owner.token,
      body: {
        childId: created._id,
        status: "granted",
        policyVersion: "v1",
      },
    });

    assert.equal(granted.status, 201);

    return created;
  }

  async function assignment(owner, targetChild) {
    return TaskAssignment.create({
      familyId: owner.familyId,
      childId: targetChild._id,
      taskId: task._id,
      assignedAt: new Date(Date.now() - 86400000),
    });
  }

  async function submit(owner, targetChild, status) {
    const assigned = await assignment(owner, targetChild);

    const res = await api(`/children/${targetChild._id}/tasks/${assigned._id}/observe`, {
      method: "POST",
      token: owner.token,
      body: {
        status,
        note: "Private parent note",
      },
    });

    assert.equal(res.status, 201, JSON.stringify(res.json));

    return res.json.observation;
  }

  const list = (query = "") => api(`${PATH}${query}`, { token: admin.token });

  before(async () => {
    await startTestApp();

    admin = await makeStaff("platform_admin");
    parent = await registerParent();
    otherParent = await registerParent();

    forbiddenStaff = await Promise.all([
      makeStaff("content_admin"),
      makeStaff("reviewer"),
      makeStaff("teacher"),
    ]);

    child = await activeChild(parent, "Layla");
    otherChild = await activeChild(otherParent, "Yusuf");

    const competency = await Competency.create({
      domain: "character",
      code: "AO-1",
      name: {
        ar: "التعاون",
        en: "Cooperation",
      },
    });

    task = await Content.create({
      title: "Help set the table",
      type: "task",
      ageBand: "9-11",
      language: "en",
      domain: "character",
      level: 1,
      estimatedMinutes: 5,
      competencies: [competency._id],
      createdBy: newId(),
      reviewedBy: newId(),
      approvedAt: new Date(),
      status: "published",
    });

    firstObservation = await submit(parent, child, "independent");

    secondObservation = await submit(parent, child, "reminder");

    thirdObservation = await submit(otherParent, otherChild, "not_observed");

    pendingAssignment = await assignment(parent, child);
  });

  after(stopTestApp);

  it("requires authentication", async () => {
    assert.equal((await api(PATH)).status, 401);
  });

  it("refuses parents and other staff roles", async () => {
    for (const user of [parent, ...forbiddenStaff]) {
      const res = await api(PATH, { token: user.token });
      assert.equal(res.status, 403);
    }
  });

  it("shows submitted observations across families", async () => {
    const res = await list();

    assert.equal(res.status, 200);
    assert.equal(res.json.count, 3);
    assert.equal(res.json.pagination.total, 3);

    const ids = res.json.observations.map((item) => item.id);

    assert.ok(ids.includes(firstObservation.id));
    assert.ok(ids.includes(secondObservation.id));
    assert.ok(ids.includes(thirdObservation.id));

    const statuses = res.json.observations.map((item) => item.status);

    assert.ok(statuses.includes("independent"));
    assert.ok(statuses.includes("reminder"));
    assert.ok(statuses.includes("not_observed"));
  });

  it("includes child and task information", async () => {
    const res = await list();

    const item = res.json.observations.find((entry) => entry.id === firstObservation.id);

    assert.equal(item.child.id, String(child._id));
    assert.equal(item.child.name, "Layla");
    assert.equal(item.task.id, String(task._id));
    assert.equal(item.task.title, "Help set the table");
    assert.equal(item.task.domain, "character");
    assert.ok(item.createdAt);
  });

  it("does not include unsubmitted assignments", async () => {
    const res = await list();

    assert.ok(
      res.json.observations.every((item) => item.assignmentId !== String(pendingAssignment._id)),
    );
  });

  it("does not expose private parent notes or sensitive fields", async () => {
    const res = await list();

    for (const item of res.json.observations) {
      assert.deepEqual(
        Object.keys(item).sort(),
        ["id", "assignmentId", "child", "task", "status", "createdAt"].sort(),
      );

      assert.deepEqual(Object.keys(item.child).sort(), ["id", "name"]);

      assert.deepEqual(Object.keys(item.task).sort(), ["domain", "id", "title"]);
    }

    assert.ok(!JSON.stringify(res.json).includes("Private parent note"));
  });

  it("returns observations newest first", async () => {
    const res = await list();

    const times = res.json.observations.map((item) => new Date(item.createdAt).getTime());

    for (let i = 1; i < times.length; i += 1) {
      assert.ok(times[i - 1] >= times[i]);
    }
  });

  it("paginates without repeating observations", async () => {
    const first = await list("?page=1&limit=2");
    const second = await list("?page=2&limit=2");

    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(first.json.count, 2);
    assert.equal(second.json.count, 1);
    assert.equal(first.json.pagination.totalPages, 2);

    const ids = [...first.json.observations, ...second.json.observations].map((item) => item.id);

    assert.equal(new Set(ids).size, 3);
  });

  it("returns an empty list beyond the last page", async () => {
    const res = await list("?page=10&limit=2");

    assert.equal(res.status, 200);
    assert.equal(res.json.count, 0);
    assert.deepEqual(res.json.observations, []);
    assert.equal(res.json.pagination.total, 3);
  });

  it("rejects invalid pagination", async () => {
    for (const query of [
      "?page=0",
      "?page=abc",
      "?page=1.5",
      "?limit=0",
      "?limit=101",
      "?unknown=1",
    ]) {
      const res = await list(query);

      assert.equal(res.status, 400, query);
    }
  });

  it("excludes observations of inactive children", async () => {
    await Child.updateOne({ _id: otherChild._id }, { $set: { status: "archived" } });

    try {
      const res = await list();

      assert.equal(res.status, 200);
      assert.equal(res.json.pagination.total, 2);

      assert.ok(res.json.observations.every((item) => item.child.id !== String(otherChild._id)));
    } finally {
      await Child.updateOne({ _id: otherChild._id }, { $set: { status: "active" } });
    }
  });

  it("audits the platform admin's access to child data", async () => {
    const filter = {
      actorId: admin.id,
      action: "child.data_accessed",
      targetType: "Child",
      result: "success",
    };

    const before = await AuditEvent.countDocuments(filter);

    const res = await list();

    assert.equal(res.status, 200);

    const after = await AuditEvent.countDocuments(filter);

    assert.equal(after, before + 2);

    const event = await AuditEvent.findOne({
      ...filter,
      targetId: child._id,
    });

    assert.ok(event);
    assert.equal(event.actorRole, "platform_admin");
  });

  it("prevents caching of child observation data", async () => {
    const res = await apiRaw(PATH, {
      token: admin.token,
    });

    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
  });

  it("is read-only even for a platform admin", async () => {
    const before = await ParentObservation.countDocuments();

    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      for (const path of [PATH, `${PATH}/${firstObservation.id}`]) {
        const res = await api(path, {
          method,
          token: admin.token,
          body: { status: "reminder" },
        });

        assert.equal(res.status, 404, `${method} ${path}`);
      }
    }

    assert.equal(await ParentObservation.countDocuments(), before);

    const original = await ParentObservation.findById(firstObservation.id);

    assert.equal(original.status, "independent");
  });
});
