import { describe, it, before, after, beforeEach } from "node:test";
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
import ParentObservation from "../../../src/features/children/models/ParentObservation.js";
import TaskAssignment from "../../../src/features/tasks/models/TaskAssignment.js";
import User from "../../../src/features/accounts/models/User.js";
import { dayOf } from "../../../src/shared/days.js";

const newId = () => new mongoose.Types.ObjectId();
const ZONE = "UTC";

// The Review admin's workspace: Taxonomy's live content and its switch, Publish with why, the review
// queue's codes, Task statistics with the parents' notes, and a story that stays on the Story planet.
describe("review workspace", () => {
  let owner, author, reviewer, child;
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
      createdBy: author.id,
      reviewedBy: reviewer.id,
      approvedAt: new Date(),
      publishedAt: new Date(),
      status: "published",
      ...fields,
    });
  const call = (path, who = reviewer, method = "GET", body = undefined) =>
    api(path, { token: who.token, method, body });
  const tasks = async () =>
    (await call(`/children/${child._id}/tasks`, owner)).json.tasks.map(({ task }) => task.title);

  before(async () => {
    await startTestApp();
    owner = await registerParent();
    author = await makeStaff("content_admin");
    reviewer = await makeStaff("reviewer");
    await User.updateOne({ _id: owner.userId }, { $set: { name: "Mariam Haddad" } });
    await User.updateOne({ _id: author.id }, { $set: { name: "Huda Karim" } });
    const made = await createChild(owner.token, { name: "Adam" });
    await call("/consents", owner, "POST", {
      childId: made._id,
      status: "granted",
      policyVersion: "v1",
    });
    child = await Child.findById(made._id);
    await Family.updateOne({ _id: child.familyId }, { $set: { timeZone: ZONE } });
  });
  after(stopTestApp);
  beforeEach(async () => {
    await Promise.all([
      Content.deleteMany({}),
      TaskAssignment.deleteMany({}),
      ParentObservation.deleteMany({}),
    ]);
  });

  it("lists the live content on Taxonomy, and deactivating hides it from children only", async () => {
    const task = await make({ code: "CW-0101", taskDates: [today()], level: "beginner" });
    const draft = await make({ title: "Draft", status: "draft" });
    assert.deepEqual(await tasks(), ["Make your bed"]);

    const listed = (await call("/content/taxonomy")).json.content;
    assert.equal(listed.length, 1);
    assert.deepEqual(listed[0], {
      id: String(task._id),
      code: "CW-0101",
      title: { en: "Make your bed", ar: "رتب سريرك" },
      type: "task",
      domain: "character",
      ageBands: ["9-11"],
      level: "beginner",
      levels: ["beginner"],
      active: true,
      used: 1,
      competencies: [],
    });

    const toggle = (id, active, who = reviewer) =>
      call(`/content/${id}/visibility`, who, "PATCH", { active });
    assert.equal((await toggle(task._id, false, author)).status, 403);
    assert.equal((await toggle(task._id, false, owner)).status, 403);
    assert.equal((await toggle(draft._id, false)).status, 404);
    assert.equal(
      (await call(`/content/${task._id}/visibility`, reviewer, "PATCH", {})).status,
      400,
    );

    assert.equal((await toggle(task._id, false)).status, 200);
    // Still published, and on Taxonomy as deactivated, but no child gets it
    assert.equal((await Content.findById(task._id)).status, "published");
    assert.equal((await call("/content/taxonomy")).json.content[0].active, false);
    assert.deepEqual(await tasks(), []);
    assert.equal((await call(`/content/${task._id}?childId=${child._id}`, owner)).status, 404);
    assert.equal((await call(`/content/${task._id}`, author)).status, 200);

    // A new version stays deactivated
    const next = await make({
      rootId: task._id,
      previousVersion: task._id,
      version: 2,
      status: "approved",
    });
    await Content.updateOne({ _id: next._id }, { $set: { hidden: true } });
    assert.equal((await toggle(task._id, true)).status, 200);
    assert.equal((await Content.findById(next._id)).hidden, false);
    assert.deepEqual(await tasks(), ["Make your bed"]);
  });

  it("shows ready, published and declined on Publish, each with why", async () => {
    await make({ title: "Live", code: "CW-0201" });
    await make({ title: "Ready", status: "approved", publishDate: "2999-01-01" });
    await make({
      title: "Declined",
      status: "rejected",
      rejection: { notes: ["Two right answers"], by: reviewer.id, at: new Date() },
    });
    await make({ title: "Waiting", status: "in_review" });
    const { items } = (await call("/content/publication-queue")).json;
    const state = Object.fromEntries(items.map((item) => [item.title, item]));
    assert.deepEqual(Object.keys(state).sort(), ["Declined", "Live", "Ready"]);
    assert.equal(state.Live.state, "published");
    assert.equal(state.Live.code, "CW-0201");
    assert.equal(state.Live.author, "Huda Karim");
    assert.equal(state.Ready.state, "ready");
    // Its day does not stop the reviewer, who may publish it before then (Mohammad, 2026-12-26)
    assert.equal(state.Ready.block, null);
    assert.equal(state.Declined.state, "declined");
    assert.deepEqual(state.Declined.reasons, ["Two right answers"]);
    assert.equal(state.Declined.declinedBy, "reviewer");
    assert.ok(items.every((item) => item.state !== "blocked"));
  });

  it("lets a Story planet story with its video go out with no competency, and says why one cannot", async () => {
    const story = (fields) =>
      make({
        type: "story",
        domain: "future_skills",
        pillars: ["future_skills"],
        level: "beginner",
        levels: ["beginner"],
        taskText: undefined,
        arabic: { title: "قصة" },
        status: "approved",
        competencies: [],
        ...fields,
      });
    const video = {
      storageKey: "story-video",
      mimeType: "video/mp4",
      size: 10,
      fileName: "story.mp4",
      status: "ready",
      uploadedAt: new Date(),
    };
    await story({ title: "With its video", video });
    await story({ title: "No video" });
    await make({ title: "Untranslated", status: "approved", arabic: { title: "رتب سريرك" } });
    const { items } = (await call("/content/publication-queue")).json;
    const block = Object.fromEntries(items.map((item) => [item.title, item.block]));
    assert.equal(block["With its video"], null);
    assert.equal(block["No video"], "mapping");
    assert.equal(block.Untranslated, "mapping");
  });

  it("gives each task's answers with the parent's note, name and account id", async () => {
    const task = await make({ code: "CW-0301", taskDates: [today()] });
    await call(`/children/${child._id}/tasks`, owner);
    const [given] = await TaskAssignment.find().lean();
    const observed = await call(
      `/children/${child._id}/tasks/${given._id}/observe`,
      owner,
      "POST",
      {
        status: "not_observed",
        note: "He forgot, we will try tomorrow.",
      },
    );
    assert.equal(observed.status, 201, JSON.stringify(observed.json));

    const list = (await call("/content/mission-statistics?q=cw-0301")).json.items;
    assert.equal(list.length, 1);
    assert.equal(list[0].code, "CW-0301");
    assert.equal(list[0].total, 1);
    // Only the counts in the list
    assert.ok(!JSON.stringify(list).includes("He forgot"));

    const path = `/content/mission-statistics/${task._id}`;
    assert.equal((await call(path, author)).status, 403);
    assert.equal((await call(`/content/mission-statistics/${newId()}`)).status, 404);
    const one = (await call(path)).json;
    assert.equal(one.task.code, "CW-0301");
    assert.deepEqual(one.outcomes.not_observed, { count: 1, percent: 100 });
    assert.equal(one.answers.length, 1);
    assert.equal(one.answers[0].status, "not_observed");
    assert.equal(one.answers[0].note, "He forgot, we will try tomorrow.");
    assert.deepEqual(one.answers[0].parent, { id: owner.userId, name: "Mariam Haddad" });
  });

  it("gives the review queue each item's code, and the dashboard each content admin's work", async () => {
    const sent = await call("/content", author, "POST", {
      title: "Kindness at home",
      type: "task",
      ageBand: "9-11",
      language: "en",
      domain: "character",
      pillars: ["character"],
      taskText: "Help someone at home.",
      arabic: { title: "اللطف في البيت", taskText: "ساعد أحدًا في البيت." },
      starter: true,
    });
    assert.equal(sent.status, 201, JSON.stringify(sent.json));
    const id = sent.json.content._id;
    const submitted = await call(`/content/${id}/submit-review`, author, "PATCH");
    assert.equal(submitted.status, 200, JSON.stringify(submitted.json));

    const [row] = (await call("/content?queue=true")).json.items;
    assert.match(row.code, /^CW-\d{4}$/);
    assert.equal(row.domain, "character");
    assert.equal(row.submitter, "Huda Karim");
    assert.equal((await call(`/content?queue=true&q=${row.code}`)).json.total, 1);

    const board = (await call("/content/review-dashboard")).json;
    assert.equal(board.review.items[0].by, "Huda Karim");
    const mine = board.team.find((admin) => admin.id === author.id);
    assert.deepEqual(
      { inReview: mine.inReview, ready: mine.ready, declined: mine.declined },
      { inReview: 1, ready: 0, declined: 0 },
    );
  });

  it("keeps a story on the Story planet", async () => {
    const story = (domain) =>
      call("/content", author, "POST", {
        title: "The lost lantern",
        type: "story",
        ageBand: "9-11",
        language: "en",
        domain,
      });
    assert.equal((await story("faith")).status, 400);
    const made = await story("future_skills");
    assert.equal(made.status, 201);
    const moved = await call(`/content/${made.json.content._id}`, author, "PATCH", {
      domain: "character",
    });
    assert.equal(moved.status, 400);
  });
});
