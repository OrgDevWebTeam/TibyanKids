import { describe, it, before, after } from "node:test";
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
import Content from "../../../src/features/content/models/Content.js";
import StoryTask from "../../../src/features/tasks/models/StoryTask.js";
import { catalog } from "../../../src/features/content/services/planetCatalog.js";
import { settings } from "../../../src/shared/settings/platformSettings.js";
import { dayOf } from "../../../src/shared/days.js";

// Building a Story: written in any order, for several ages and levels, with its video, its task, and
// what its author tells the parents under that task. The story is made as the form makes it, with no
// competency ids. Synthetic data only.
describe("a story and its task", () => {
  let author, reviewer, parent, child, storyId, missionId;

  const send = (method, path, token, body) => api(path, { method, token, body });
  const story = (more = {}) => ({
    title: "The lost lantern",
    type: "story",
    // createChild makes a nine-year-old; the levels come in any order
    ageBand: "6-8",
    ageBands: ["9-11", "6-8"],
    levels: ["advanced", "beginner"],
    language: "en",
    domain: "future_skills",
    pillars: ["future_skills"],
    outcomes: ["Asia tells the truth"],
    arabic: { title: "الفانوس الضائع", outcomes: ["آسيا تقول الحقيقة"] },
    ...more,
  });
  const tasks = async () =>
    (await api(`/children/${child._id}/tasks`, { token: parent.token })).json;

  async function publish(id) {
    const publishDate = dayOf(new Date(), settings.timeZone);
    const approved = await send("PATCH", `/content/${id}/approve`, reviewer.token, { publishDate });
    assert.equal(approved.status, 200, JSON.stringify(approved.json));
    const published = await send("PATCH", `/content/${id}/publish`, reviewer.token);
    assert.equal(published.status, 200, JSON.stringify(published.json));
  }

  before(async () => {
    await startTestApp();
    author = await makeStaff("content_admin");
    reviewer = await makeStaff("reviewer");
    parent = await registerParent();
    child = await createChild(parent.token);
    await send("POST", "/consents", parent.token, {
      childId: child._id,
      status: "granted",
      policyVersion: "v1",
    });
  });
  after(stopTestApp);

  it("keeps the challenge and the outcomes of a draft before it has a task", async () => {
    const made = await send("POST", "/content", author.token, story());
    assert.equal(made.status, 201, JSON.stringify(made.json));
    storyId = made.json.content._id;
    assert.deepEqual(made.json.content.ageBands, ["6-8", "9-11"]);
    assert.deepEqual(made.json.content.levels, ["beginner", "advanced"]);
    assert.equal(made.json.content.level, "beginner");

    const pkg = {
      taskId: null,
      outcomes: ["Asia tells the truth"],
      outcomeCompetencies: ["character"],
      challenge: {
        prompt: "What did Asia find?",
        options: [{ text: "A lantern" }, { text: "A cat" }],
      },
    };
    const saved = await send("PUT", `/stories/${storyId}/task`, author.token, pkg);
    assert.equal(saved.status, 201, JSON.stringify(saved.json));
    assert.equal(saved.json.package.taskId, null);
    assert.equal(saved.json.package.challenge.options.length, 2);
    const early = await send("PATCH", `/stories/${storyId}/task/publish`, author.token);
    assert.equal(early.status, 409, JSON.stringify(early.json));
  });

  it("goes to review only with its video, its task and everything in both languages", async () => {
    const problems = async () => {
      const refused = await send("PATCH", `/stories/${storyId}/submit-review`, author.token);
      assert.equal(refused.status, 409, JSON.stringify(refused.json));
      return refused.json.problems.map((p) => `${p.part}:${p.code}`);
    };
    assert.deepEqual(await problems(), [
      "story:video_missing",
      "package:challenge_arabic_missing",
      "package:challenge_arabic_choice_missing",
      "package:challenge_answer_missing",
    ]);
    missionId = (
      await send("POST", "/content", author.token, {
        title: "Return something",
        type: "task",
        ageBand: "6-8",
        ageBands: ["6-8", "9-11"],
        language: "en",
        domain: "future_skills",
        pillars: ["future_skills"],
        taskText: "Give one thing back.",
        arabic: { title: "أعد شيئًا", taskText: "أعد شيئًا اليوم." },
      })
    ).json.content._id;
    await send("PUT", `/stories/${storyId}/task`, author.token, {
      taskId: missionId,
      outcomes: ["Asia tells the truth"],
      outcomeCompetencies: ["character"],
    });
    assert.deepEqual(await problems(), ["story:video_missing"]);

    const setVideo = (status) =>
      Content.collection.updateOne(
        { title: "The lost lantern" },
        { $set: { video: { status, fileName: "a.mp4", uploadedAt: new Date() } } },
      );
    await setVideo("processing");
    assert.deepEqual(await problems(), ["story:video_missing"]);
    await setVideo("ready");
    const arabic = (outcomes) =>
      send("PATCH", `/content/${storyId}`, author.token, {
        arabic: { title: "الفانوس الضائع", outcomes },
      });
    await arabic([""]);
    assert.deepEqual(await problems(), ["story:outcome_arabic_missing"]);
    await arabic(["آسيا تقول الحقيقة"]);
    const sent = await send("PATCH", `/stories/${storyId}/submit-review`, author.token);
    assert.equal(sent.status, 200, JSON.stringify(sent.json));
  });

  it("lets the reviewer correct what the parents read, in both languages", async () => {
    const texts = [{ key: "outcome.0", en: "Asia told the truth", ar: "قالت آسيا الحقيقة" }];
    const saved = await send("PATCH", `/content/${storyId}/texts`, reviewer.token, { texts });
    assert.equal(saved.status, 200, JSON.stringify(saved.json));
    const read = await Content.findById(storyId).lean();
    assert.deepEqual(read.outcomes, ["Asia told the truth"]);
    assert.deepEqual(read.arabic.outcomes, ["قالت آسيا الحقيقة"]);
    assert.deepEqual([...(await StoryTask.findOne({ storyId })).outcomes], ["Asia told the truth"]);
  });

  it("is on the planet of every level and age it was made for, and of no other", async () => {
    await publish(storyId);
    assert.equal((await StoryTask.findOne({ storyId })).status, "draft");
    await publish(missionId);
    assert.equal((await StoryTask.findOne({ storyId })).status, "published");

    const on = async (ageBand, level) =>
      (await catalog({ _id: child._id, familyId: child.familyId, ageBand }, { level })).planets
        .story.size;
    assert.equal(await on("9-11", "beginner"), 1);
    assert.equal(await on("6-8", "advanced"), 1);
    assert.equal(await on("9-11", "intermediate"), 0);
    assert.equal(await on("12-14", "beginner"), 0);
    for (const [level, total] of [
      ["advanced", 1],
      ["intermediate", 0],
    ]) {
      const list = await api(`/content?type=story&level=${level}`, { token: author.token });
      assert.equal(list.json.total, total, level);
    }
  });

  it("gives its task when the child finishes it, with what the parents should know", async () => {
    assert.equal((await tasks()).count, 0);
    const finish = () =>
      send("POST", `/children/${child._id}/stories/${storyId}/complete`, parent.token);
    const first = await finish();
    assert.equal(first.status, 201, JSON.stringify(first.json));
    assert.equal(first.json.task.task.id, missionId);
    await finish();

    const about = {
      title: { en: "The lost lantern", ar: "الفانوس الضائع" },
      notes: [{ en: "Asia told the truth", ar: "قالت آسيا الحقيقة" }],
    };
    const list = await tasks();
    assert.equal(list.count, 1);
    assert.equal(list.tasks[0].forParent, false);
    assert.deepEqual(list.tasks[0].story, about);
    assert.equal(list.meals.total, 1);
    const overview = async () =>
      (await api(`/children/${child._id}/insights/weekly/overview`, { token: parent.token })).json
        .week.tasks;
    assert.deepEqual((await overview())[0].story, about);

    // Deactivated on Taxonomy: the task goes with it, and comes back with it
    await Content.updateOne({ _id: storyId }, { $set: { hidden: true } });
    assert.equal((await tasks()).count, 0);
    assert.equal((await tasks()).meals.total, 0);
    assert.deepEqual(await overview(), []);
    await Content.updateOne({ _id: storyId }, { $set: { hidden: false } });
    assert.equal((await tasks()).count, 1);
  });

  it("can come without a task: it needs no outcomes, and the child gets no task for it", async () => {
    const plain = story({
      title: "The quiet cat",
      outcomes: [],
      arabic: { title: "القطة الهادئة" },
    });
    const id = (await send("POST", "/content", author.token, plain)).json.content._id;
    await send("PUT", `/stories/${id}/task`, author.token, { taskId: null, outcomes: [] });
    await Content.collection.updateOne(
      { title: "The quiet cat" },
      { $set: { video: { status: "ready", fileName: "b.mp4", uploadedAt: new Date() } } },
    );
    const sent = await send("PATCH", `/stories/${id}/submit-review`, author.token);
    assert.equal(sent.status, 200, JSON.stringify(sent.json));
    await publish(id);
    assert.equal((await StoryTask.findOne({ storyId: id })).status, "published");

    const journey = await api(`/stories/${id}/task?childId=${child._id}`, { token: parent.token });
    assert.equal(journey.status, 200, JSON.stringify(journey.json));
    assert.equal(journey.json.task, null);
    const before = (await tasks()).count;
    const done = await send("POST", `/children/${child._id}/stories/${id}/complete`, parent.token);
    assert.equal(done.status, 201, JSON.stringify(done.json));
    assert.equal(done.json.task, null);
    assert.equal((await tasks()).count, before);
  });

  it("lists tasks and family tasks apart", async () => {
    const suggestion = await send("POST", "/content", author.token, {
      title: "Cook together",
      type: "task",
      ageBand: "9-11",
      language: "en",
      domain: null,
      pillars: [],
      taskText: "Let your child stir the soup.",
    });
    assert.equal(suggestion.status, 201, JSON.stringify(suggestion.json));
    const titles = async (path) =>
      (await api(path, { token: author.token })).json.items.map((item) => item.title);
    assert.deepEqual(await titles("/content?type=task&family=true"), ["Cook together"]);
    assert.deepEqual(await titles("/content?type=task&family=false"), ["Return something"]);
    assert.deepEqual(await titles("/content/sent?type=task&family=false"), ["Return something"]);
    assert.deepEqual(await titles("/content/sent?type=task&family=true"), []);
  });
});
