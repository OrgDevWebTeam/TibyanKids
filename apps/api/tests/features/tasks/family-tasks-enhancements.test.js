import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Content from "../../../src/features/content/models/Content.js";
import TaskAssignment from "../../../src/features/tasks/models/TaskAssignment.js";
import ParentObservation from "../../../src/features/children/models/ParentObservation.js";
import Child from "../../../src/features/children/models/Child.js";
import { startTestApp, stopTestApp, api, registerParent, createChild } from "../../helpers/api.js";

const DAY = 86400000;
const newId = () => new mongoose.Types.ObjectId();

describe("Family Tasks enhancements", () => {
  let parent;
  let child;
  let task;

  before(async () => {
    await startTestApp();
    parent = await registerParent();
    const made = await createChild(parent.token);

    await api("/consents", {
      method: "POST",
      token: parent.token,
      body: {
        childId: made.id,
        status: "granted",
        policyVersion: "v1",
      },
    });

    child = await Child.findById(made.id);

    task = await Content.create({
      title: "Help at home",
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
  });

  after(stopTestApp);

  async function assignment(daysAgo = 0) {
    const { insertedId } = await TaskAssignment.collection.insertOne({
      familyId: child.familyId,
      childId: child._id,
      taskId: task._id,
      assignedAt: new Date(Date.now() - daysAgo * DAY),
      expiresAt: new Date(Date.now() + DAY),
      createdAt: new Date(),
    });

    return insertedId;
  }

  const observe = (id) =>
    api(`/children/${child.id}/tasks/${id}/observe`, {
      method: "POST",
      token: parent.token,
      body: { status: "independent" },
    });

  const note = (id, token = parent.token) =>
    api(`/children/${child.id}/tasks/${id}/observation`, {
      method: "PATCH",
      token,
      body: { note: "Completed successfully" },
    });

  it("saves an additional note within 24 hours", async () => {
    const id = await assignment();
    assert.equal((await observe(id)).status, 201);

    const res = await note(id);
    assert.equal(res.status, 200, JSON.stringify(res.json));

    const saved = await ParentObservation.findOne({
      assignmentId: id,
    });

    assert.equal(saved.additionalNote, "Completed successfully");
    assert.equal(saved.status, "independent");
  });

  it("rejects a note after 24 hours", async () => {
    const id = await assignment(2);
    assert.equal((await observe(id)).status, 201);

    await TaskAssignment.collection.updateOne(
      { _id: id },
      { $set: { completedAt: new Date(Date.now() - 25 * 3600000) } },
    );

    assert.equal((await note(id)).status, 409);
  });

  it("awards 7 XP for a late task", async () => {
    const id = await assignment(1);
    const res = await observe(id);

    assert.equal(res.status, 201);
    assert.equal(res.json.reward.xp, 7);
  });

  it("protects notes from another family", async () => {
    const id = await assignment();
    await observe(id);

    const stranger = await registerParent();
    assert.equal((await note(id, stranger.token)).status, 404);
  });
});
