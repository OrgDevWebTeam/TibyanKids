import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startTestApp, stopTestApp, api, makeStaff } from "../helpers/api.js";
import { selectTask } from "../../src/tasks/selectTask.js";
import { settings } from "../../src/config/platformSettings.js";
import { familyDay, showsOn, showsOnFilter } from "../../src/tasks/missionSchedule.js";

// Add content · Mission (tibyan v2, "content admin"): a mission is written in English and Arabic,
// has no level and no time, and shows every day from a start date or on one day only.
describe("adding a mission", () => {
  let author;

  const mission = (overrides = {}) => ({
    title: "Say Bismillah before you eat",
    type: "task",
    ageBand: "6-8",
    language: "en",
    domain: "faith",
    pillars: ["faith"],
    taskText: "Say Bismillah out loud before every meal.",
    arabic: { title: "قل بسم الله قبل أن تأكل", taskText: "قل بسم الله بصوت واضح قبل كل وجبة." },
    daily: true,
    taskDate: "2026-12-22",
    ...overrides,
  });
  const create = (body) => api("/content", { method: "POST", token: author.token, body });
  const submit = (id) =>
    api(`/content/${id}/submit-review`, { method: "PATCH", token: author.token });

  before(async () => {
    await startTestApp();
    author = await makeStaff("content_admin");
  });

  after(stopTestApp);

  it("follows the platform's time zone, as an admin set it", () => {
    const { timeZone } = settings;
    try {
      const late = new Date("2026-12-22T22:30:00Z");
      settings.timeZone = "UTC";
      assert.equal(familyDay(late), "2026-12-22");
      settings.timeZone = "Asia/Amman";
      assert.equal(familyDay(late), "2026-12-23");
    } finally {
      settings.timeZone = timeZone;
    }
  });

  it("saves both languages and the schedule, with no level or time", async () => {
    const res = await create(mission());
    assert.equal(res.status, 201, JSON.stringify(res.json));
    const saved = res.json.content;
    assert.equal(saved.arabic.title, "قل بسم الله قبل أن تأكل");
    assert.equal(saved.daily, true);
    assert.equal(saved.taskDate, "2026-12-22");
    assert.equal(saved.level, undefined);
    assert.equal(saved.estimatedMinutes, undefined);
  });

  it("still needs a level and a time for everything else", async () => {
    const res = await create({ title: "Lesson", type: "lesson", ageBand: "6-8", domain: "faith" });
    assert.equal(res.status, 400);
    assert.match(JSON.stringify(res.json), /Level is required/);
  });

  it("refuses unknown Arabic fields and a schedule that is not true or false", async () => {
    assert.equal((await create(mission({ arabic: { name: "x" } }))).status, 400);
    assert.equal((await create(mission({ daily: "yes" }))).status, 400);
  });

  it("sends a whole mission to review with no competency", async () => {
    const { json } = await create(mission());
    const res = await submit(json.content._id);
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.equal(res.json.content.status, "in_review");
  });

  it("lists everything a mission lacks before review, as in Ola's error frame", async () => {
    const { json } = await create(
      mission({
        arabic: { taskText: "ابتسم وسلّم على أحد جيرانك." },
        taskDate: null,
        daily: false,
      }),
    );
    const res = await submit(json.content._id);
    assert.equal(res.status, 409);
    assert.deepEqual(
      res.json.problems.map((p) => p.code),
      ["arabic_title_missing", "task_date_missing"],
    );
  });

  it("keeps a draft with empty fields, then takes the rest as a change and sends it", async () => {
    const draft = mission({
      taskText: null,
      arabic: { title: null, taskText: null },
      taskDate: null,
    });
    const created = await create(draft);
    assert.equal(created.status, 201, JSON.stringify(created.json));
    const id = created.json.content._id;

    // The type cannot change, so the web leaves it out of a change
    const whole = { ...mission({ pillars: ["faith", "character"] }), type: undefined };
    const changed = await api(`/content/${id}`, {
      method: "PATCH",
      token: author.token,
      body: whole,
    });
    assert.equal(changed.status, 200, JSON.stringify(changed.json));
    assert.deepEqual(changed.json.content.pillars, ["faith", "character"]);
    assert.equal((await submit(id)).status, 200);
  });
});

describe("when a mission shows", () => {
  it("shows a daily mission from its start date, and a one-day one only on its day", () => {
    const daily = { daily: true, taskDate: "2026-12-22" };
    const once = { daily: false, taskDate: "2026-12-18" };
    assert.equal(showsOn(daily, "2026-12-21"), false);
    assert.equal(showsOn(daily, "2026-12-22"), true);
    assert.equal(showsOn(daily, "2027-01-30"), true);
    assert.equal(showsOn(once, "2026-12-18"), true);
    assert.equal(showsOn(once, "2026-12-19"), false);
    assert.equal(showsOn({ taskDate: null }, "2026-12-19"), true);
  });

  it("asks the database for the same thing", () => {
    assert.deepEqual(showsOnFilter("2026-12-19").$or, [
      { taskDate: null },
      { daily: true, taskDate: { $lte: "2026-12-19" } },
      { daily: { $ne: true }, taskDate: "2026-12-19" },
    ]);
  });

  it("lets a mission with no level fit a child of any Arabic level", () => {
    const choice = selectTask({
      ageBand: "6-8",
      levels: { arabic: 4 },
      competencyStatus: {},
      tasks: [{ id: "m1", ageBand: "6-8", domain: "arabic", competencyCodes: [] }],
      recentTaskIds: [],
    });
    assert.equal(choice.contentId, "m1");
  });
});
