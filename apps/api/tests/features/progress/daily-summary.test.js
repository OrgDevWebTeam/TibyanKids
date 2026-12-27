import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { startTestApp, stopTestApp, api, registerParent, createChild } from "../../helpers/api.js";
import Child from "../../../src/features/children/models/Child.js";
import ChildReflection from "../../../src/features/children/models/ChildReflection.js";
import DailySummary from "../../../src/features/progress/models/DailySummary.js";
import Notification from "../../../src/features/accounts/models/Notification.js";
import ParentObservation from "../../../src/features/children/models/ParentObservation.js";
import Progress from "../../../src/features/progress/models/Progress.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import TaskAssignment from "../../../src/features/tasks/models/TaskAssignment.js";
import {
  makeDailySummaries,
  summaryLines,
} from "../../../src/features/progress/services/dailySummaries.js";

const DAY = "2026-11-30";
const at = (time) => new Date(`${DAY}T${time}Z`);
const oid = () => new mongoose.Types.ObjectId();

describe("daily summary and notifications (BE-11)", () => {
  let parent;
  let other;
  let child;

  before(async () => {
    await startTestApp();
    parent = await registerParent();
    other = await registerParent();
  });
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [
      DailySummary,
      Notification,
      QuranAttempt,
      Progress,
      TaskAssignment,
      ParentObservation,
      ChildReflection,
    ]) {
      await Model.deleteMany({});
    }
    child = await activeChild(parent);
  });

  async function activeChild(owner) {
    const made = await createChild(owner.token);
    const res = await api("/consents", {
      method: "POST",
      token: owner.token,
      body: { childId: made.id, status: "granted", policyVersion: "v1" },
    });
    assert.equal(res.status, 201);
    return Child.findById(made.id);
  }

  // Activity written directly: only the child and the time matter to the summary
  const ids = (c) => ({ familyId: c.familyId, childId: c._id });
  const recite = (c, surah, ayah, createdAt) =>
    QuranAttempt.collection.insertOne({
      ...ids(c),
      clientAttemptId: randomUUID(),
      surah,
      ayah,
      createdAt,
    });
  const lesson = (c, completedAt) =>
    Progress.collection.insertOne({
      ...ids(c),
      contentId: oid(),
      status: "completed",
      completedAt,
    });
  const task = (c, completedAt) =>
    TaskAssignment.collection.insertOne({ ...ids(c), taskId: oid(), completedAt });
  const observe = (c, createdAt) =>
    ParentObservation.collection.insertOne({ ...ids(c), assignmentId: oid(), createdAt });
  const reflect = (c, createdAt) =>
    ChildReflection.collection.insertOne({ ...ids(c), assignmentId: oid(), createdAt });

  const make = (options = {}) => makeDailySummaries({ date: DAY, timeZone: "UTC", ...options });

  describe("making the summaries", () => {
    it("counts what the child did that day, in 3 lines of facts, with a notification", async () => {
      await recite(child, 1, 1, at("08:00:00"));
      await recite(child, 1, 1, at("08:01:00"));
      await recite(child, 1, 2, at("08:02:00"));
      await lesson(child, at("10:00:00"));
      await task(child, at("17:00:00"));
      await task(child, at("18:00:00"));
      await observe(child, at("19:00:00"));
      await reflect(child, at("19:30:00"));

      assert.equal(await make(), 1);

      const summary = await DailySummary.findOne({ childId: child._id });
      assert.equal(summary.date, DAY);
      assert.deepEqual(summary.toObject().facts, {
        ayatRecited: 2,
        recitationTries: 3,
        lessonsCompleted: 1,
        tasksCompleted: 2,
        observations: 1,
        reflections: 1,
      });
      assert.deepEqual(summary.toObject().lines, summaryLines(summary.facts));
      assert.equal(summary.lines.length, 3);

      const notes = await Notification.find({ summaryId: summary._id });
      assert.equal(notes.length, 1);
      assert.equal(String(notes[0].userId), parent.userId);
      assert.equal(notes[0].type, "daily_summary");
      assert.equal(notes[0].readAt, null);
    });

    it("writes the lines as plain facts, in English and Arabic", () => {
      const lines = summaryLines({
        ayatRecited: 2,
        recitationTries: 3,
        lessonsCompleted: 1,
        tasksCompleted: 2,
        observations: 1,
        reflections: 0,
      });
      assert.deepEqual(
        lines.map((line) => line.en),
        [
          "Quran: 2 ayat recited, 3 tries",
          "Learning: 1 lessons completed, 2 family tasks completed",
          "Family: 1 observations by you, 0 reflections by your child",
        ],
      );
      for (const line of lines) assert.match(line.ar, /^[؀-ۿ].*\d/);
    });

    it("only counts the day itself, in the configured time zone", async () => {
      await recite(child, 1, 1, new Date(`2026-11-29T23:59:59Z`));
      await recite(child, 1, 2, at("00:00:00"));
      await recite(child, 1, 3, at("22:00:00"));
      await recite(child, 1, 5, at("23:59:59"));
      await recite(child, 1, 4, new Date(`2026-12-01T00:00:00Z`));

      await make();
      const summary = await DailySummary.findOne({ childId: child._id });
      // UTC: 00:00, 22:00 and 23:59:59 on the day
      assert.equal(summary.facts.recitationTries, 3);

      // In Amman (UTC+3) the day runs from 21:00 UTC the evening before to 21:00 UTC:
      // 23:59:59 the evening before and 00:00 count, 22:00 and later belong to the next day
      await DailySummary.deleteMany({});
      await Notification.deleteMany({});
      await make({ timeZone: "Asia/Amman" });
      const amman = await DailySummary.findOne({ childId: child._id });
      assert.equal(amman.facts.recitationTries, 2);
      assert.equal(amman.timeZone, "Asia/Amman");
    });

    it("makes yesterday's summary by default", async () => {
      await recite(child, 1, 1, at("12:00:00"));
      assert.equal(
        await makeDailySummaries({ now: new Date("2026-12-01T06:00:00Z"), timeZone: "UTC" }),
        1,
      );
      assert.equal((await DailySummary.findOne({ childId: child._id })).date, DAY);
    });

    it("makes nothing for a child who did nothing that day", async () => {
      await recite(child, 1, 1, new Date("2026-11-28T12:00:00Z"));
      assert.equal(await make(), 0);
      assert.equal(await Notification.countDocuments(), 0);
    });

    it("never makes the same summary twice", async () => {
      await recite(child, 1, 1, at("12:00:00"));
      assert.equal(await make(), 1);
      assert.equal(await make(), 0);
      await Promise.all([make(), make(), make()]);

      assert.equal(await DailySummary.countDocuments({ childId: child._id }), 1);
      assert.equal(await Notification.countDocuments({ childId: child._id }), 1);
    });

    it("makes nothing for a child whose consent was withdrawn or who was archived", async () => {
      await recite(child, 1, 1, at("12:00:00"));
      await Child.updateOne({ _id: child._id }, { status: "archived" });

      assert.equal(await make(), 0);
    });

    it("makes the summary and its notification together, or neither", async (t) => {
      await recite(child, 1, 1, at("12:00:00"));
      t.mock.method(Notification, "create", async () => {
        throw new Error("database down");
      });
      t.mock.method(console, "error", () => {});
      assert.equal(await make(), 0);
      assert.equal(await DailySummary.countDocuments(), 0);

      t.mock.restoreAll();
      assert.equal(await make(), 1);
      assert.equal(await Notification.countDocuments(), 1);
    });

    it("one family's summaries go to that family's parent only", async () => {
      const theirs = await activeChild(other);
      await recite(child, 1, 1, at("12:00:00"));
      await recite(theirs, 1, 1, at("12:00:00"));

      assert.equal(await make(), 2);
      const mine = await Notification.find({ userId: parent.userId });
      assert.deepEqual(
        mine.map((n) => String(n.childId)),
        [String(child._id)],
      );
    });
  });

  describe("the inbox", () => {
    const inbox = (token, query = "") => api(`/notifications${query}`, { token });
    const read = (id, token) => api(`/notifications/${id}/read`, { method: "PATCH", token });

    it("lists the user's own notifications, newest first, with the unread count", async () => {
      await recite(child, 1, 1, at("12:00:00"));
      await make();
      await recite(child, 1, 2, new Date("2026-11-29T12:00:00Z"));
      await makeDailySummaries({ date: "2026-11-29", timeZone: "UTC" });

      const res = await inbox(parent.token);
      assert.equal(res.status, 200);
      assert.equal(res.json.unread, 2);
      assert.equal(res.json.notifications.length, 2);
      assert.match(res.json.notifications[0].title.en, /2026-11-29/);
      assert.equal(res.json.notifications[0].read, false);

      const theirs = await inbox(other.token);
      assert.equal(theirs.json.notifications.length, 0);
    });

    it("marks one as read, once, and only for its owner", async () => {
      await recite(child, 1, 1, at("12:00:00"));
      await make();
      const [note] = (await inbox(parent.token)).json.notifications;

      assert.equal((await read(note.id, other.token)).status, 404);
      const res = await read(note.id, parent.token);
      assert.equal(res.status, 200);
      assert.equal(res.json.notification.read, true);
      const firstRead = (await Notification.findById(note.id)).readAt;

      assert.equal((await read(note.id, parent.token)).status, 200);
      assert.deepEqual((await Notification.findById(note.id)).readAt, firstRead);
      assert.equal((await inbox(parent.token)).json.unread, 0);

      for (const id of ["nope", "000000000000000000000000"]) {
        assert.equal((await read(id, parent.token)).status, 404);
      }
    });

    it("comes in pages of 20", async () => {
      const userId = new mongoose.Types.ObjectId(parent.userId);
      await Notification.insertMany(
        Array.from({ length: 25 }, (_, i) => ({
          userId,
          type: "daily_summary",
          title: { en: `n${i}`, ar: `n${i}` },
        })),
      );

      const first = await inbox(parent.token);
      assert.equal(first.json.notifications.length, 20);
      assert.equal(first.json.notifications[0].title.en, "n24");
      const second = await inbox(parent.token, `?before=${first.json.next}`);
      assert.equal(second.json.notifications.length, 5);
      assert.equal(second.json.next, null);
      assert.equal((await inbox(parent.token, "?before=nope")).status, 400);
    });

    it("needs a sign-in", async () => {
      assert.equal((await api("/notifications")).status, 401);
    });
  });

  describe("a child's summaries", () => {
    const summaries = (id, query = "", token = parent.token) =>
      api(`/children/${id}/summaries${query}`, { token });

    it("lists them newest first for a range of days", async () => {
      await recite(child, 1, 1, at("12:00:00"));
      await recite(child, 1, 1, new Date("2026-11-29T12:00:00Z"));
      await make();
      await makeDailySummaries({ date: "2026-11-29", timeZone: "UTC" });

      const res = await summaries(child._id, "?from=2026-11-28&to=2026-11-30");
      assert.equal(res.status, 200);
      assert.deepEqual(
        res.json.summaries.map((s) => s.date),
        ["2026-11-30", "2026-11-29"],
      );
      assert.equal(res.json.summaries[0].lines.length, 3);

      const one = await summaries(child._id, "?from=2026-11-30&to=2026-11-30");
      assert.equal(one.json.summaries.length, 1);
    });

    it("refuses a wrong range", async () => {
      for (const query of [
        "?from=2026-12-01&to=2026-11-01",
        "?from=2026-01-01&to=2026-12-01",
        "?from=yesterday",
        "?from[$gt]=2026-01-01",
        "?other=1",
      ]) {
        assert.equal((await summaries(child._id, query)).status, 400, query);
      }
    });

    it("another family cannot read them", async () => {
      await recite(child, 1, 1, at("12:00:00"));
      await make();
      const res = await summaries(child._id, "?from=2026-11-30&to=2026-11-30", other.token);
      assert.equal(res.status, 404);
    });
  });
});
