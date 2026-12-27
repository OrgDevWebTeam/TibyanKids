import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { api, createChild, registerParent, startTestApp, stopTestApp } from "../../helpers/api.js";
import { settings } from "../../../src/shared/settings/platformSettings.js";
import Child from "../../../src/features/children/models/Child.js";
import Content from "../../../src/features/content/models/Content.js";
import ParentObservation from "../../../src/features/children/models/ParentObservation.js";
import Progress from "../../../src/features/progress/models/Progress.js";
import RewardEvent from "../../../src/features/progress/models/RewardEvent.js";
import SessionNote from "../../../src/features/teaching/models/SessionNote.js";
import TaskAssignment from "../../../src/features/tasks/models/TaskAssignment.js";
import TeacherNote from "../../../src/features/teaching/models/TeacherNote.js";
import User from "../../../src/features/accounts/models/User.js";
import { addDays, dayOf } from "../../../src/shared/days.js";
import { weeklyPlanetXp } from "../../../src/features/progress/services/planetXp.js";
import { previousWeek, weekOf } from "../../../src/shared/weeks.js";

const oid = () => new mongoose.Types.ObjectId();
const LAST = previousWeek();
const THIS = weekOf(dayOf(new Date(), settings.timeZone));
const at = (offset) => new Date(`${addDays(LAST.from, offset)}T12:00:00Z`);

describe("the week's overview", () => {
  let parent;
  let other;
  let child;
  let mine;

  before(async () => {
    await startTestApp();
    parent = await registerParent();
    other = await registerParent();
  });
  after(stopTestApp);

  beforeEach(async () => {
    const made = await createChild(parent.token);
    await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: made.id, status: "granted", policyVersion: "v1" },
    });
    child = await Child.findById(made.id);
    mine = { childId: child._id, familyId: child.familyId };
  });

  const overview = (query = `?from=${LAST.from}&to=${LAST.to}`, token = parent.token) =>
    api(`/children/${child._id}/insights/weekly/overview${query}`, { token });

  const reward = (key, points, day) =>
    RewardEvent.collection.insertOne({
      ...mine,
      source: key.split(":")[0],
      key,
      points,
      day,
      occurredAt: new Date(`${day}T12:00:00Z`),
    });

  async function task(title, day, more = {}, observed) {
    const { insertedId: taskId } = await Content.collection.insertOne({
      type: "task",
      title,
      domain: "character",
      status: "published",
      starter: false,
    });
    const { insertedId } = await TaskAssignment.collection.insertOne({
      ...mine,
      taskId,
      assignedAt: at(day),
      expiresAt: at(day + 7),
      completedAt: null,
      ...more,
    });
    if (observed) {
      await ParentObservation.collection.insertOne({
        ...mine,
        assignmentId: insertedId,
        status: observed,
        createdAt: at(day),
      });
    }
  }

  it("is this week when no week is given, with nothing in it yet", async () => {
    const { status, json } = await overview("");
    assert.equal(status, 200);
    assert.equal(json.week.from, THIS.from);
    assert.equal(json.week.to, THIS.to);
    assert.equal(json.week.current, true);
    assert.equal(json.week.dailyActivity.length, 7);
    assert.ok(json.week.dailyActivity.every((day) => !day.active));
    assert.deepEqual(json.week.tasks, []);
    assert.deepEqual(json.week.reviews, []);
    assert.equal(json.week.progress.length, 5);
  });

  it("gives a finished week's XP and active days, and leaves out the days around it", async () => {
    await reward("quran_ayah:1:1", 10, LAST.from);
    await reward("quran_ayah:1:2", 10, LAST.to);
    await reward("quran_ayah:1:3", 10, addDays(LAST.to, 1));
    await reward("quran_ayah:1:4", 10, addDays(LAST.from, -7));
    await Progress.collection.insertOne({
      ...mine,
      contentId: oid(),
      status: "completed",
      completedAt: at(2),
    });
    const { week } = (await overview()).json;
    const quran = week.progress.find((item) => item.domain === "quran");
    assert.equal(quran.xp, 20);
    assert.equal(quran.change, 10);
    assert.equal(week.current, false);
    assert.deepEqual(
      week.dailyActivity.filter((day) => day.active).map((day) => day.date),
      [addDays(LAST.from, 2)],
    );
  });

  it("compares a week that is not over with the same days of the week before", async () => {
    const tuesday = addDays(LAST.from, 1);
    await reward("arabic_item:letters:L-BA", 5, tuesday);
    await reward("arabic_item:letters:L-TA", 5, addDays(tuesday, -7));
    // Later in the week before: not one of the same days
    await reward("arabic_item:letters:L-THA", 5, addDays(tuesday, -4));
    const { domains } = await weeklyPlanetXp(child, tuesday, 2);
    const arabic = domains.find((item) => item.domain === "arabic");
    assert.deepEqual([arabic.xp, arabic.change, arabic.trend], [5, 0, "steady"]);
  });

  it("lists the week's tasks, done and not done, the first day's first", async () => {
    await task("Open", 3);
    await task("Not yet", 2, { completedAt: at(2) }, "not_observed");
    await task("Done", 1, { completedAt: at(1), childDoneAt: at(1) }, "independent");
    await task("Another week", -3);
    const { week } = (await overview()).json;
    assert.deepEqual(
      week.tasks.map(({ title, done, observation }) => [title.en, done, observation]),
      [
        ["Done", true, "independent"],
        ["Not yet", false, "not_observed"],
        ["Open", false, null],
      ],
    );
  });

  it("says what each task asks, in both languages, or its description when it has no text", async () => {
    await task("Older", 1);
    await task("Tidy up", 2);
    await Content.collection.updateOne(
      { title: "Older" },
      { $set: { description: "Tidy the toys." } },
    );
    await Content.collection.updateOne(
      { title: "Tidy up" },
      { $set: { taskText: "Put the toys away.", arabic: { taskText: "رتب الألعاب." } } },
    );
    await TaskAssignment.collection.updateOne(
      { ...mine, assignedAt: at(2) },
      { $set: { forParent: true, completedAt: at(2) } },
    );
    const { week } = (await overview()).json;
    assert.deepEqual(
      week.tasks.map(({ text, forParent, done }) => [text, forParent, done]),
      [
        [{ en: "Tidy the toys.", ar: null }, false, false],
        [{ en: "Put the toys away.", ar: "رتب الألعاب." }, true, true],
      ],
    );
  });

  it("gives what teachers said that week, without their email or an open review", async () => {
    const { insertedId: teacherId } = await User.collection.insertOne({
      name: "Huda",
      email: `${oid()}@example.com`,
      role: "teacher",
    });
    const note = (more) =>
      TeacherNote.collection.insertOne({
        ...mine,
        sessionId: oid(),
        source: "uncertain_ayah",
        surah: 1,
        ayah: 2,
        attemptId: oid(),
        status: "closed",
        decision: "correct",
        comment: "Lovely",
        decidedBy: teacherId,
        decidedAt: at(1),
        ...more,
      });
    await note({});
    await note({ decidedAt: at(-1) });
    await note({ status: "open", decision: null, decidedAt: null });
    await note({ source: "incomplete_session", attemptId: null, decision: "noted" });
    await SessionNote.collection.insertOne({
      ...mine,
      teacherId,
      kind: "weekly",
      sessionId: oid(),
      date: null,
      text: "Great lesson",
      createdAt: at(4),
    });

    const { json } = await overview();
    assert.deepEqual(
      json.week.reviews.map((r) => [r.kind, r.ayah, r.decision, r.comment, r.teacherName]),
      [
        ["session", null, null, "Great lesson", "Huda"],
        ["quran", 2, "correct", "Lovely", "Huda"],
      ],
    );
    assert.ok(json.week.reviews[1].surah.en);
    assert.doesNotMatch(JSON.stringify(json), /@example/);
  });

  it("refuses a week to come, part of a week and another family", async () => {
    const next = weekOf(addDays(THIS.from, 7));
    assert.equal((await overview(`?from=${next.from}&to=${next.to}`)).status, 400);
    assert.equal((await overview(`?from=${LAST.from}&to=${LAST.from}`)).status, 400);
    assert.equal((await overview("", other.token)).status, 404);
  });

  it("names this week in the history", async () => {
    const { json } = await api(`/children/${child._id}/insights/weekly/history`, {
      token: parent.token,
    });
    assert.deepEqual(json.current, THIS);
    assert.equal(json.weeks[0].from, LAST.from);
  });
});
