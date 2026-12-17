// FR-NOT-001: the parent is asked how a finished task went, and reminded once a day of open tasks
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestApp, stopTestApp, api, registerParent, createChild } from "../helpers/api.js";
import Child from "../../src/Models/Child.js";
import Content from "../../src/Models/Content.js";
import Family from "../../src/Models/Family.js";
import Notification from "../../src/Models/Notification.js";
import TaskAssignment from "../../src/Models/TaskAssignment.js";
import User from "../../src/Models/User.js";
import { sendTaskReminders } from "../../src/tasks/taskNotices.js";

const oid = () => new mongoose.Types.ObjectId();

describe("Task notices", () => {
  let parent, child, token;
  before(async () => {
    await startTestApp();
    await Notification.init();
    parent = await registerParent();
    const created = await createChild(parent.token, { name: "Layla" });
    const consent = await api("/consents", {
      token: parent.token,
      method: "POST",
      body: { childId: created.id, status: "granted", policyVersion: "v1" },
    });
    assert.equal(consent.status, 201);
    child = await Child.findByIdAndUpdate(created.id, { gender: "female" }, { new: true });
    const qr = await api("/children/" + child.id + "/child-login", {
      method: "POST",
      token: parent.token,
    });
    token = (await api("/auth/child-login", { method: "POST", body: { code: qr.json.code } })).json
      .token;
  });
  after(stopTestApp);

  const scope = () => ({ childId: child._id, familyId: child.familyId });
  const task = async (title) => {
    const _id = oid();
    await Content.collection.insertOne({
      _id,
      rootId: _id,
      version: 1,
      title,
      type: "task",
      domain: "character",
      pillars: ["character"],
      competencies: [],
      ageBand: child.ageBand,
      status: "published",
    });
    return TaskAssignment.create({ ...scope(), taskId: _id });
  };
  const inbox = async () =>
    (await api("/notifications", { token: parent.token })).json.notifications;
  const clear = () =>
    Promise.all([TaskAssignment.deleteMany(scope()), Notification.deleteMany({})]);

  it("asks the parent once when the child finishes a task, and reads it when they answer", async () => {
    await clear();
    const assignment = await task("Shared a snack at home");
    const done = () =>
      api(`/children/${child.id}/tasks/${assignment.id}/done`, { method: "POST", token });
    assert.equal((await done()).status, 200);
    assert.equal((await done()).status, 200);

    const notices = (await inbox()).filter((n) => n.type === "task_done");
    assert.equal(notices.length, 1);
    assert.equal(notices[0].assignmentId, assignment.id);
    assert.equal(notices[0].childId, child.id);
    assert.deepEqual(notices[0].title, { en: "Layla finished a task", ar: "أنهت Layla مهمة" });
    assert.equal(notices[0].details.en, "Shared a snack at home — tap to say how it went.");
    assert.equal(notices[0].read, false);

    const observed = await api(`/children/${child.id}/tasks/${assignment.id}/observe`, {
      method: "POST",
      token: parent.token,
      body: { status: "independent" },
    });
    assert.equal(observed.status, 201, JSON.stringify(observed.json));
    assert.equal((await inbox()).find((n) => n.type === "task_done").read, true);
  });

  it("reminds once a day after 07:30 in the family's zone, with the open tasks only", async () => {
    await clear();
    await Family.updateOne({ _id: child.familyId }, { timeZone: "Asia/Amman" });
    await task("Tidy up together");
    await task("share a snack");
    const finished = await task("Water the plant");
    finished.childDoneAt = new Date();
    await finished.save();

    // 07:00 and 08:00 in Amman (UTC+3)
    const early = new Date("2030-01-10T04:00:00Z");
    const later = new Date("2030-01-10T05:00:00Z");
    // Both dates are immutable in the model
    await TaskAssignment.collection.updateMany(scope(), {
      $set: { assignedAt: early, expiresAt: new Date("2030-01-15") },
    });
    assert.equal(await sendTaskReminders(early), 0);
    assert.equal(await sendTaskReminders(later), 1);
    assert.equal(await sendTaskReminders(later), 0);

    const [reminder] = (await inbox()).filter((n) => n.type === "task_reminder");
    assert.deepEqual(reminder.title, {
      en: "Layla: both of today's tasks are open",
      ar: "Layla: مهمتا اليوم متاحتان",
    });
    assert.equal(reminder.details.en, "Tidy up together, then share a snack — any time today.");
    assert.equal(reminder.details.ar, "Tidy up together، ثم share a snack — في أي وقت اليوم.");

    // The next day again, and never when the parent turned it off
    const nextDay = new Date("2030-01-11T05:00:00Z");
    await User.updateOne(
      { _id: parent.userId },
      { "preferences.notifications.dailyReminder": false },
    );
    assert.equal(await sendTaskReminders(nextDay), 0);
    await User.updateOne(
      { _id: parent.userId },
      { "preferences.notifications.dailyReminder": true },
    );
    assert.equal(await sendTaskReminders(nextDay), 1);
  });
});
