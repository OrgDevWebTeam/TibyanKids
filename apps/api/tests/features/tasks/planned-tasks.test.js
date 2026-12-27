import { describe, it, before, after, afterEach, beforeEach } from "node:test";
import assert from "node:assert/strict";
// First: it sets the environment the app reads
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";
import mongoose from "mongoose";
import Child from "../../../src/features/children/models/Child.js";
import Content from "../../../src/features/content/models/Content.js";
import Family from "../../../src/features/accounts/models/Family.js";
import Progress from "../../../src/features/progress/models/Progress.js";
import RewardEvent from "../../../src/features/progress/models/RewardEvent.js";
import QuranLesson from "../../../src/features/quran/models/QuranLesson.js";
import TaskAssignment from "../../../src/features/tasks/models/TaskAssignment.js";
import { addDays, dayOf } from "../../../src/shared/days.js";
import {
  giveScheduledTasks,
  refreshTasks,
  settleLinkedTasks,
} from "../../../src/features/tasks/services/scheduledTasks.js";

import { taskDays } from "../../../src/features/tasks/services/taskDays.js";

const newId = () => new mongoose.Types.ObjectId();
const ZONE = "UTC";

// Add content · Task: on the days picked, once for a new child, for one or more age bands, and
// linked to content or confirmed by the parent.
describe("planned tasks", () => {
  let owner, author, child;
  const today = () => dayOf(new Date(), ZONE);

  const make = (fields = {}) =>
    Content.create({
      title: "Make your bed",
      type: "task",
      ageBand: "9-11", // createChild makes a nine-year-old
      language: "en",
      domain: "character",
      taskText: "Make your bed before breakfast.",
      arabic: { title: "رتب سريرك", taskText: "رتب سريرك قبل الفطور." },
      createdBy: newId(),
      reviewedBy: newId(),
      approvedAt: new Date(),
      publishedAt: new Date(),
      status: "published",
      ...fields,
    });
  const lesson = (fields = {}) =>
    make({
      title: "Kindness",
      type: "lesson",
      level: "beginner",
      estimatedMinutes: 5,
      material: {
        format: "character",
        title: { en: "Kindness", ar: "لطف" },
        questions: [
          {
            code: "q1",
            prompt: { en: "What do you do?", ar: "ماذا تفعل؟" },
            choices: [
              { code: "a", label: { en: "Help", ar: "أساعد" } },
              { code: "b", label: { en: "Laugh", ar: "أضحك" } },
            ],
            answer: "a",
          },
        ],
      },
      competencies: [newId()],
      ...fields,
    });
  const tasks = async (token = owner.token, id = child._id) =>
    (await api(`/children/${id}/tasks`, { token })).json;
  const observe = (id, status = "independent") =>
    api(`/children/${child._id}/tasks/${id}/observe`, {
      method: "POST",
      token: owner.token,
      body: { status },
    });
  const newChild = async (name) => {
    const made = await createChild(owner.token, { name });
    await api("/consents", {
      method: "POST",
      token: owner.token,
      body: { childId: made._id, status: "granted", policyVersion: "v1" },
    });
    return Child.findById(made._id);
  };
  const finish = (contentId) =>
    Progress.create({
      familyId: child.familyId,
      childId: child._id,
      contentId,
      status: "completed",
    });

  before(async () => {
    await startTestApp();
    await TaskAssignment.init();
    owner = await registerParent();
    author = await makeStaff("content_admin");
    child = await newChild("Layla");
    await Family.updateOne({ _id: child.familyId }, { $set: { timeZone: ZONE } });
  });
  after(stopTestApp);
  beforeEach(async () => {
    await Promise.all([
      Content.deleteMany({}),
      TaskAssignment.deleteMany({}),
      Progress.deleteMany({}),
      QuranLesson.deleteMany({}),
      RewardEvent.deleteMany({}),
    ]);
    child = await Child.findById(child._id);
  });

  it("gives a task on its day once, with its words in both languages", async () => {
    await make({ taskDates: [today()] });
    await make({ title: "Tomorrow's", taskDates: [addDays(today(), 1)] });
    await make({ title: "Yesterday's", taskDates: [addDays(today(), -1)] });

    const [first, second] = await Promise.all([tasks(), tasks()]);
    assert.equal(first.tasks.length, 1);
    assert.equal(second.tasks.length, 1);
    assert.equal(await TaskAssignment.countDocuments(), 1);
    const [task] = first.tasks;
    assert.equal(task.today, true);
    assert.equal(task.link, null);
    assert.deepEqual(task.task.text, {
      en: "Make your bed before breakfast.",
      ar: "رتب سريرك قبل الفطور.",
    });
    assert.equal(task.task.arabicTitle, "رتب سريرك");
  });

  it("gives it again on each of its other days", async () => {
    await make({ taskDates: ["2026-12-22", "2026-12-24"] });
    for (const at of ["2026-12-22T08:00Z", "2026-12-22T19:00Z", "2026-12-23T08:00Z"]) {
      await giveScheduledTasks(child, { zone: ZONE, now: new Date(at) });
    }
    assert.equal(await TaskAssignment.countDocuments(), 1);
    await giveScheduledTasks(child, { zone: ZONE, now: new Date("2026-12-24T08:00Z") });
    assert.deepEqual((await TaskAssignment.distinct("scheduleKey")).sort(), [
      "2026-12-22",
      "2026-12-24",
    ]);
  });

  it("follows the family's own time zone, not the platform's", async () => {
    await make({ taskDates: ["2026-12-23"] });
    const late = new Date("2026-12-22T22:30:00Z"); // already the 23rd in Amman
    await giveScheduledTasks(child, { zone: "America/New_York", now: late });
    assert.equal(await TaskAssignment.countDocuments(), 0);

    await Family.updateOne({ _id: child.familyId }, { $set: { timeZone: "Asia/Amman" } });
    assert.equal(await refreshTasks(child, late), "Asia/Amman");
    assert.equal(await TaskAssignment.countDocuments(), 1);
    await Family.updateOne({ _id: child.familyId }, { $set: { timeZone: ZONE } });
  });

  it("gives a new edition of a task only once on the same day", async () => {
    const old = await make({ taskDates: [today()] });
    await tasks();
    await Content.updateOne({ _id: old._id }, { status: "archived" });
    await make({ taskDates: [today()], rootId: old._id, version: 2 });
    assert.equal((await tasks()).tasks.length, 1);
  });

  it("gives a starter task once, only to a child created after it was published", async () => {
    await make({ title: "Choose your corner", starter: true });
    assert.equal((await tasks()).tasks.length, 0);

    const newcomer = await newChild("Omar");
    assert.equal((await tasks(owner.token, newcomer._id)).tasks.length, 1);
    await giveScheduledTasks(newcomer, {
      zone: ZONE,
      now: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
    });
    assert.equal(await TaskAssignment.countDocuments({ childId: newcomer._id }), 1);
  });

  it("is for each of its age bands, and for no other", async () => {
    await make({ title: "Older", ageBand: "12-14", taskDates: [today()] });
    await make({ title: "Both", ageBands: ["9-11", "6-8"], taskDates: [today()] });
    const { tasks: found } = await tasks();
    assert.deepEqual(
      found.map((task) => task.task.title),
      ["Both"],
    );
    // The first of them is kept for what reads one band
    assert.equal((await Content.findOne({ title: "Both" })).ageBand, "6-8");
    const list = await api("/content?type=task&ageBand=9-11", { token: author.token });
    assert.deepEqual(
      list.json.items.map((item) => item.title),
      ["Both"],
    );
  });

  it("completes a linked task with its content, feeds the pet, and lets no parent mark it", async () => {
    const kind = await lesson();
    await make({ taskDates: [today()], link: { kind: "content", contentRoot: kind._id } });

    const [open] = (await tasks()).tasks;
    assert.equal(open.status, "pending");
    assert.deepEqual(open.link, {
      planet: "character",
      contentId: String(kind._id),
      title: { en: "Kindness", ar: "رتب سريرك" },
    });
    assert.equal((await observe(open.id)).status, 409);

    await finish(kind._id);
    const after = await tasks();
    const done = after.tasks.find((task) => task.id === open.id);
    assert.equal(done.status, "completed");
    assert.ok(done.childDoneAt);
    // Its only lesson is done, so the child moves up a level: the parent still reads what it was
    assert.equal(done.link.title.en, "Kindness");
    assert.deepEqual(after.meals, { eaten: 1, total: 1 });
    assert.equal((await tasks()).meals.eaten, 1);
  });

  it("opens the linked lesson on its planet, and only one the child can open", async () => {
    await lesson({ title: "First" });
    const second = await lesson({ title: "Second" });
    const advanced = await lesson({ title: "Advanced", level: "advanced" });
    const open = async (id) => {
      const path = `/children/${child._id}/character/lesson${id ? `?open=${id}` : ""}`;
      const res = await api(path, { token: owner.token });
      assert.equal(res.status, 200, JSON.stringify(res.json));
      return res.json.lesson.id;
    };
    assert.equal(await open(second._id), String(second._id));
    // It stays open until it is finished
    assert.equal(await open(), String(second._id));
    assert.equal(await open(advanced._id), String(second._id));
    assert.equal(await open("not-an-id"), String(second._id));
  });

  it("names the linked content to the team, and never to a family", async () => {
    const kind = await lesson();
    const task = await make({ link: { kind: "content", contentRoot: kind._id } });
    const team = await api(`/content/${task._id}`, { token: author.token });
    assert.deepEqual(team.json.linkedTitle, { en: "Kindness", ar: "رتب سريرك" });
    const family = await api(`/content/${task._id}`, { token: owner.token });
    assert.equal(family.json.linkedTitle, undefined);
    assert.equal(family.json.content?.link, undefined);
  });

  it("does not give a linked task the child cannot open or has already finished", async () => {
    const finished = await lesson({ title: "Finished" });
    const advanced = await lesson({ title: "Advanced", level: "advanced" });
    const older = await lesson({ title: "Older", ageBand: "12-14" });
    await finish(finished._id);
    await TaskAssignment.deleteMany({});
    const noQuestions = await lesson({ title: "Only a text", material: undefined });
    for (const { _id } of [finished, advanced, older, noQuestions]) {
      await make({ taskDates: [today()], link: { kind: "content", contentRoot: _id } });
    }
    assert.equal((await tasks()).tasks.length, 0);
  });

  it("completes a task linked to the day's Quran lesson when that lesson is done", async () => {
    await make({ taskDates: [today()], link: { kind: "quran" } });
    // Before the placement test the child has no Quran lesson yet
    assert.equal((await tasks()).tasks.length, 0);
    await Child.updateOne({ _id: child._id }, { $set: { quranLevel: 0 } });

    const [open] = (await tasks()).tasks;
    assert.deepEqual(open.link, { planet: "quran", contentId: null, title: null });
    await QuranLesson.create({
      familyId: child.familyId,
      childId: child._id,
      level: "beginner",
      surah: 112,
      fromAyah: 1,
      toAyah: 1,
      status: "done",
      day: today(),
      doneAt: new Date(),
    });
    assert.equal((await tasks()).tasks[0].status, "completed");
    await Child.updateOne({ _id: child._id }, { $set: { quranLevel: null } });
  });

  it("does not count content finished after the task ended", async () => {
    const kind = await lesson();
    await make({ taskDates: [today()], link: { kind: "content", contentRoot: kind._id } });
    await tasks();
    await TaskAssignment.collection.updateOne(
      {},
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );
    await finish(kind._id);
    await settleLinkedTasks(child, { zone: ZONE });
    assert.equal(await TaskAssignment.countDocuments({ completedAt: { $ne: null } }), 0);
  });

  it("never gives a planned task after a lesson, only on its own days", async () => {
    await make({ domain: "faith", taskDates: [addDays(today(), 3)] });
    await make({ domain: "faith", starter: true });
    const res = await api(`/children/${child._id}/tasks/after-planet`, {
      method: "POST",
      token: owner.token,
      body: { domain: "faith" },
    });
    assert.equal(res.json.task, null);
  });

  // The content admin's tasks decide the pet's meals and the streak (Osama, 23/12)
  describe("the day's meals and streak", () => {
    const DAY = 24 * 60 * 60 * 1000;
    const ago = (days) => new Date(Date.now() - days * DAY);
    const rewards = async () =>
      (await api(`/children/${child._id}/rewards`, { token: owner.token })).json.rewards;
    /** A child who joined ten days ago, with a task planned on each of these days. */
    const planOn = async (...days) => {
      await Child.collection.updateOne({ _id: child._id }, { $set: { createdAt: ago(10) } });
      child = await Child.findById(child._id);
      return make({ taskDates: days.map((day) => addDays(today(), -day)), publishedAt: ago(9) });
    };
    const openedAndDone = async (days, doneAt = ago(days)) => {
      await giveScheduledTasks(child, { zone: ZONE, now: ago(days) });
      await TaskAssignment.updateMany(
        { scheduleKey: addDays(today(), -days) },
        { $set: { childDoneAt: doneAt, completedAt: doneAt } },
      );
    };

    // Finishing the only lesson moves the child up a level
    afterEach(() =>
      Child.collection.updateOne(
        { _id: child._id },
        { $set: { createdAt: new Date() }, $unset: { level: 1 } },
      ),
    );

    it("has as many meals as today's tasks, more than three too, and none without tasks", async () => {
      assert.deepEqual((await tasks()).meals, { eaten: 0, total: 0 });
      const made = [];
      for (const n of [1, 2, 3, 4, 5])
        made.push(await make({ title: `Task ${n}`, taskDates: [today()] }));
      const { meals, tasks: list } = await tasks();
      assert.deepEqual(meals, { eaten: 0, total: 5 });
      await observe(list[0].id);
      assert.deepEqual((await tasks()).meals, { eaten: 1, total: 5 });
      // One deactivated while it is open is no longer asked for
      const open = list[1].task.id;
      await Content.updateOne({ _id: open }, { $set: { hidden: true } });
      assert.deepEqual((await tasks()).meals, { eaten: 1, total: 4 });
    });

    it("lights today only with the last of its tasks, and keeps it lit", async () => {
      const kind = await lesson();
      await make({ taskDates: [today()] });
      await make({ taskDates: [today()], link: { kind: "content", contentRoot: kind._id } });
      const list = (await tasks()).tasks;
      const home = list.find((task) => !task.link);
      const first = await observe(home.id);
      assert.equal(first.json.reward.streak, 0);
      assert.equal((await rewards()).streak.activeToday, false);
      // The linked one is done with its lesson, before the list is opened again
      await finish(kind._id);
      assert.deepEqual((await rewards()).streak, { current: 1, longest: 1, activeToday: true });
      await make({ title: "Added later", taskDates: [today()] });
      assert.equal((await tasks()).meals.total, 3);
      assert.equal((await rewards()).streak.activeToday, true);
    });

    it("does not light a day with a task answered Not yet", async () => {
      await make({ taskDates: [today()] });
      const [task] = (await tasks()).tasks;
      const answer = await observe(task.id, "not_observed");
      assert.equal(answer.json.reward.streak, 0);
      assert.deepEqual((await tasks()).meals, { eaten: 0, total: 1 });
    });

    it("passes over a day without tasks, and counts a task confirmed late for its own day", async () => {
      await planOn(4, 2, 1);
      await openedAndDone(4);
      await openedAndDone(2);
      await giveScheduledTasks(child, { zone: ZONE, now: ago(1) });
      assert.equal((await rewards()).streak.current, 0);
      const waiting = (await tasks()).tasks.find((task) => task.status === "pending");
      assert.equal((await observe(waiting.id)).json.reward.streak, 3);
      assert.deepEqual((await rewards()).streak, { current: 3, longest: 3, activeToday: false });
      assert.equal((await tasks()).meals.total, 0);
    });

    it("breaks the streak on a planned day the app was not opened", async () => {
      await planOn(3, 2, 1);
      await openedAndDone(3);
      await openedAndDone(1);
      assert.deepEqual((await rewards()).streak, { current: 1, longest: 1, activeToday: false });
    });
  });

  describe("written in Add content", () => {
    const body = (fields) => ({
      title: "Make your bed",
      type: "task",
      ageBand: "6-8",
      domain: "character",
      taskText: "Make your bed.",
      arabic: { title: "رتب سريرك", taskText: "رتب سريرك." },
      ...fields,
    });
    const create = (fields) =>
      api("/content", { method: "POST", token: author.token, body: body(fields) });
    const submit = (id) =>
      api(`/content/${id}/submit-review`, { method: "PATCH", token: author.token });

    it("keeps the days in order and once each, and several age bands", async () => {
      const res = await create({
        ageBands: ["12-14", "6-8"],
        taskDates: ["2026-12-24", "2026-12-22", "2026-12-24"],
      });
      assert.equal(res.status, 201, JSON.stringify(res.json));
      const { content } = res.json;
      assert.deepEqual(content.taskDates, ["2026-12-22", "2026-12-24"]);
      assert.equal(content.taskDate, "2026-12-22");
      assert.deepEqual(content.ageBands, ["6-8", "12-14"]);
      assert.equal((await submit(content._id)).status, 200);
    });

    it("sends a starter task with no day, but nothing with neither", async () => {
      const starter = await create({ starter: true, taskDates: [] });
      assert.equal((await submit(starter.json.content._id)).status, 200);
      const none = await create({ taskDates: [] });
      const refused = await submit(none.json.content._id);
      assert.deepEqual(
        refused.json.problems.map(({ code }) => code),
        ["task_date_missing"],
      );
    });

    it("links only published lessons and stories, and can take the link away", async () => {
      const draft = await lesson({ status: "draft" });
      const link = (contentRoot) => ({ kind: "content", contentRoot });
      assert.equal((await create({ link: link(draft._id) })).status, 400);
      assert.equal((await create({ link: { kind: "arabic", contentRoot: newId() } })).status, 400);

      // Nothing a child could finish: a lesson with no questions, a story with no video
      const story = (video) =>
        lesson({ type: "story", domain: "future_skills", material: undefined, video });
      for (const { _id } of [await lesson({ material: undefined }), await story()]) {
        assert.equal((await create({ link: link(_id) })).status, 400);
      }
      const watched = await story({
        status: "ready",
        storageKey: "k",
        fileName: "a.mp4",
        uploadedAt: new Date(),
      });
      assert.equal((await create({ link: link(watched._id) })).status, 201);

      const live = await lesson();
      const made = await create({ link: link(live._id), taskDates: ["2026-12-22"] });
      assert.equal(made.json.content.link.contentRoot, String(live._id));
      const cleared = await api(`/content/${made.json.content._id}`, {
        method: "PATCH",
        token: author.token,
        body: { link: null },
      });
      assert.equal(cleared.status, 200, JSON.stringify(cleared.json));
      assert.equal(cleared.json.content.link?.kind, undefined);
    });
  });

  it("gives a task only to its level, and one without a level to all", async () => {
    const titles = async () => (await tasks()).tasks.map(({ task }) => task.title).sort();
    await make({ title: "All", taskDates: [today()] });
    await make({ title: "Beginner", level: "beginner", taskDates: [today()] });
    await make({ title: "Advanced", level: "advanced", taskDates: [today()] });
    assert.deepEqual(await titles(), ["All", "Beginner"]);
    await Child.updateOne({ _id: child._id }, { $set: { level: "advanced" } });
    // What was given today stays
    assert.deepEqual(await titles(), ["Advanced", "All", "Beginner"]);
    await Child.updateOne({ _id: child._id }, { $unset: { level: 1 } });
  });

  it("takes a task's level away with null, which nothing else can", async () => {
    const send = (method, path, body) =>
      api(`/content${path}`, { method, token: author.token, body });
    const base = { ageBand: "9-11", language: "en", domain: "faith", title: "Synthetic" };
    const made = await send("POST", "", { ...base, type: "task", level: "advanced" });
    assert.equal(made.json.content.level, "advanced", JSON.stringify(made.json));
    const changed = await send("PATCH", `/${made.json.content._id}`, { level: null });
    assert.equal(changed.status, 200, JSON.stringify(changed.json));
    assert.equal(changed.json.content.level ?? null, null);
    assert.equal((await send("POST", "", { ...base, type: "task", level: null })).status, 201);
    assert.equal((await send("POST", "", { ...base, type: "lesson", level: null })).status, 400);
    const story = await send("POST", "", {
      ...base,
      type: "story",
      domain: "future_skills",
      level: "beginner",
    });
    const refused = await send("PATCH", `/${story.json.content._id}`, { level: null });
    assert.equal(refused.status, 400);
  });

  it("keeps a family task on no planet", async () => {
    const send = (method, path, body) =>
      api(`/content${path}`, { method, token: author.token, body });
    const base = { ageBand: "9-11", language: "en", title: "Brush your teeth" };
    const made = await send("POST", "", { ...base, type: "task", domain: null, pillars: [] });
    assert.equal(made.status, 201, JSON.stringify(made.json));
    assert.equal(made.json.content.domain ?? null, null);
    const path = `/${made.json.content._id}`;

    // Onto a planet, and off it again
    const on = await send("PATCH", path, { domain: "faith", pillars: ["faith", "character"] });
    assert.equal(on.json.content.domain, "faith", JSON.stringify(on.json));
    assert.equal((await send("PATCH", path, { pillars: [] })).status, 400);
    const off = await send("PATCH", path, { domain: null });
    assert.equal(off.json.content.domain ?? null, null, JSON.stringify(off.json));
    assert.deepEqual(off.json.content.pillars, ["character"]);

    // Only a task
    for (const type of ["lesson", "story"]) {
      const body = { ...base, type, domain: null, level: "beginner", estimatedMinutes: 5 };
      assert.equal((await send("POST", "", body)).status, 400);
    }
    const story = await send("POST", "", { ...base, type: "story", domain: "future_skills" });
    const refused = await send("PATCH", `/${story.json.content._id}`, { domain: null });
    assert.equal(refused.status, 400);
  });

  it("suggests a family task to the parent for its day, and leaves the child out of it", async () => {
    const done = (id, token = owner.token) =>
      api(`/children/${child._id}/tasks/${id}/done`, { method: "POST", token });
    await make({ domain: undefined, pillars: [], taskDates: [today()] });
    const list = await tasks();
    const [task] = list.tasks;
    assert.equal(task.forParent, true);
    assert.equal(task.task.domain, null);
    assert.equal(task.task.text.en, "Make your bed before breakfast.");
    assert.equal(task.story, null);
    // Until the family's day ends
    assert.equal(dayOf(new Date(new Date(task.expiresAt).getTime() - 1), ZONE), today());
    assert.equal(new Date(task.expiresAt).toISOString(), `${addDays(today(), 1)}T00:00:00.000Z`);
    // Not the child's: no meal to earn, and nothing to observe
    assert.deepEqual(list.meals, { eaten: 0, total: 0 });
    assert.equal((await observe(task.id)).status, 409);

    const stranger = await registerParent();
    assert.equal((await done(task.id, stranger.token)).status, 404);
    const first = await done(task.id);
    assert.equal(first.status, 200, JSON.stringify(first.json));
    assert.equal(first.json.duplicate, false);
    assert.equal((await done(task.id)).json.duplicate, true);
    const [after] = (await tasks()).tasks;
    assert.equal(after.status, "completed");
    assert.equal(after.childDoneAt, null);
    assert.equal(await RewardEvent.countDocuments({ source: "family_task" }), 0);

    // A task of the child's is still observed, never marked done
    await make({ taskDates: [today()] });
    const own = (await tasks()).tasks.find((item) => !item.forParent);
    assert.equal((await done(own.id)).status, 409);
  });

  it("does not take a suggestion that is over", async () => {
    await make({ domain: undefined, pillars: [], taskDates: [today()] });
    const [task] = (await tasks()).tasks;
    await TaskAssignment.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(task.id) },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );
    const late = await api(`/children/${child._id}/tasks/${task.id}/done`, {
      method: "POST",
      token: owner.token,
    });
    assert.equal(late.status, 409);
  });

  it("keeps the streak when a day had only a suggestion for the parent", async () => {
    const yesterday = addDays(today(), -1);
    await Child.collection.updateOne(
      { _id: child._id },
      { $set: { createdAt: new Date(`${addDays(today(), -5)}T08:00:00Z`) } },
    );
    const early = new Date(`${addDays(today(), -4)}T08:00:00Z`);
    await make({ domain: undefined, pillars: [], taskDates: [yesterday], publishedAt: early });
    const { missed } = await taskDays(await Child.findById(child._id), { zone: ZONE });
    assert.deepEqual([...missed], []);
  });

  it("gives the day's tasks in the order the content admin arranged", async () => {
    const titles = async () => (await tasks()).tasks.map(({ task }) => task.title);
    const day = { taskDates: [today()] };
    const [a, b] = [await make({ title: "A", ...day }), await make({ title: "B", ...day })];
    const c = await make({ title: "C", domain: undefined, pillars: [], ...day });
    const put = (items, who = author) =>
      api("/content/planets/tasks/order", {
        method: "PUT",
        token: who.token,
        body: { items: items.map((item) => String(item._id ?? item)) },
      });
    const listed = async () =>
      (await api("/content/planets", { token: author.token })).json.tasks.map(({ id }) => id);
    const ids = (...items) => items.map((item) => String(item._id));

    assert.deepEqual(await listed(), ids(c, b, a));
    assert.equal((await put([a, b], owner)).status, 403);
    // One planet's tasks change places among themselves; the family task keeps its own
    assert.equal((await put([a, b])).status, 200);
    assert.deepEqual(await listed(), ids(c, a, b));
    assert.deepEqual(await titles(), ["C", "A", "B"]);
    assert.equal((await put([b, c, a])).status, 200);
    assert.deepEqual(await titles(), ["B", "C", "A"]);
    assert.equal((await put([newId()])).status, 409);
  });

  it("moves a published task from a planet to the family tasks and back, once approved", async () => {
    const reviewer = await makeStaff("reviewer");
    const task = await make({ pillars: ["character", "faith"], taskDates: [today()] });
    const move = async (id, domain) => {
      const send = async (method, path, who = author, body = undefined) => {
        const res = await api(`/content/${path}`, { method, token: who.token, body });
        assert.ok(res.status < 300, `${path} ${JSON.stringify(res.json)}`);
        return res.json.content;
      };
      const { _id } = await send("POST", `${id}/new-version`);
      const saved = await send("PATCH", _id, author, { domain });
      await send("PATCH", `${_id}/submit-review`);
      // Children keep it where it was until then
      assert.equal((await Content.findById(id).lean()).status, "published");
      await send("PATCH", `${_id}/approve`, reviewer, { publishDate: today() });
      await send("PATCH", `${_id}/publish`);
      return saved;
    };
    const family = await move(task._id, null);
    assert.equal(family.domain ?? null, null);
    assert.deepEqual(family.pillars, ["faith"]);
    const quran = await move(family._id, "quran");
    assert.equal(quran.domain, "quran");
    assert.deepEqual(quran.pillars, ["quran", "faith"]);
    assert.equal((await tasks()).tasks[0].task.domain, "quran");
  });
});
