// FR-NOT-001: the parent is reminded once a day of the child's open family tasks, when they want it
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestApp, stopTestApp, api, registerParent, createChild } from "../../helpers/api.js";
import Child from "../../../src/features/children/models/Child.js";
import Content from "../../../src/features/content/models/Content.js";
import Family from "../../../src/features/accounts/models/Family.js";
import Notification from "../../../src/features/accounts/models/Notification.js";
import TaskAssignment from "../../../src/features/tasks/models/TaskAssignment.js";
import User from "../../../src/features/accounts/models/User.js";
import { sendTaskReminders } from "../../../src/features/tasks/services/taskReminders.js";

const oid = () => new mongoose.Types.ObjectId();

describe("Task reminders", () => {
  let parent, child;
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
    // 13:00: a reminder missed in the morning is not made up any more
    assert.equal(await sendTaskReminders(new Date("2030-01-10T10:00:00Z")), 0);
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

  it("sends nothing without an open task", async () => {
    await clear();
    assert.equal(await sendTaskReminders(new Date("2030-01-12T05:00:00Z")), 0);
  });
});
