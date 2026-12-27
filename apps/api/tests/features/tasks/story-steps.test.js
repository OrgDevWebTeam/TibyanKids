import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestApp, stopTestApp, api, makeStaff } from "../../helpers/api.js";
import Content from "../../../src/features/content/models/Content.js";

// Building a Story (tibyan v2, "content admin"): step 2 · Challenge (a question and choices in
// English and Arabic, with the correct answer), step 4 · Outcomes (each with its competencies), and
// "Send to review" for the whole story. docs/contracts/story-package.md. Synthetic data only.

describe("Building a Story: challenge, outcomes and send to review", () => {
  let author;

  const create = (body) => api("/content", { method: "POST", token: author.token, body });
  const savePackage = (storyId, body, token = author.token) =>
    api(`/stories/${storyId}/task`, { method: "PUT", token, body });
  const readPackage = (storyId) => api(`/stories/${storyId}/task`, { token: author.token });
  const send = (storyId, token = author.token) =>
    api(`/stories/${storyId}/submit-review`, { method: "PATCH", token });
  const read = (id) => api(`/content/${id}`, { token: author.token });

  const story = (overrides = {}) => ({
    title: "Asia & Sham: The lost lantern",
    type: "story",
    ageBand: "6-8",
    level: "beginner",
    language: "en",
    domain: "future_skills",
    pillars: ["future_skills"],
    arabic: { title: "آسيا وشام: الفانوس الضائع" },
    ...overrides,
  });
  const mission = (overrides = {}) => ({
    title: "Return something that isn't yours",
    type: "task",
    ageBand: "6-8",
    language: "en",
    domain: "future_skills",
    pillars: ["future_skills", "character"],
    taskText: "With a grown-up, find one thing to give back to its owner today.",
    arabic: { title: "أعِد شيئًا ليس لك", taskText: "مع أحد الكبار، ابحث عن شيء تعيده اليوم." },
    daily: false,
    taskDate: null,
    ...overrides,
  });
  const challenge = (overrides = {}) => ({
    prompt: "What did Asia do with the lantern she found?",
    arabicPrompt: "ماذا فعلت آسيا بالفانوس الذي وجدته؟",
    options: [
      { text: "She gave it back to its owner", arabicText: "أعادته إلى صاحبه" },
      { text: "She kept it for herself", arabicText: "احتفظت به لنفسها" },
    ],
    answer: 0,
    ...overrides,
  });
  const complete = (taskId, overrides = {}) => ({
    taskId,
    outcomes: ["Tell the truth, even when it is hard", 'Say "Bismillah" before starting something'],
    outcomeCompetencies: [["character", "faith"], ["faith"]],
    challenge: challenge(),
    ...overrides,
  });

  /** A story with its video and its mission, as a draft; returns their ids. */
  async function draftStory(storyOverrides = {}) {
    const storyId = (await create(story(storyOverrides))).json.content._id;
    await Content.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(storyId) },
      { $set: { video: { status: "ready", fileName: "a.mp4", uploadedAt: new Date() } } },
    );
    const missionId = (await create(mission())).json.content._id;
    return { storyId, missionId };
  }

  before(async () => {
    await startTestApp();
    author = await makeStaff("content_admin");
  });

  after(async () => {
    await stopTestApp();
  });

  it("keeps the challenge in both languages with its answer, and each outcome's competencies", async () => {
    const { storyId, missionId } = await draftStory();
    const saved = await savePackage(storyId, complete(missionId));
    assert.equal(saved.status, 201, JSON.stringify(saved.json));

    const res = await readPackage(storyId);
    assert.equal(res.status, 200, JSON.stringify(res.json));
    const pkg = res.json.package;
    assert.deepEqual(pkg.outcomeCompetencies, [["character", "faith"], ["faith"]]);
    assert.equal(pkg.challenge.arabicPrompt, "ماذا فعلت آسيا بالفانوس الذي وجدته؟");
    assert.deepEqual(pkg.challenge.options[1], {
      text: "She kept it for herself",
      arabicText: "احتفظت به لنفسها",
    });
    assert.equal(pkg.challenge.answer, 0);

    // Replacing the draft keeps the new fields too, and a third choice is fine. One name for each
    // outcome is what older clients send.
    const third = { text: "She asked a grown-up", arabicText: "سألت أحد الكبار" };
    const again = await savePackage(
      storyId,
      complete(missionId, {
        outcomeCompetencies: ["character", null],
        challenge: challenge({ options: [...challenge().options, third], answer: 2 }),
      }),
    );
    assert.equal(again.status, 200, JSON.stringify(again.json));
    assert.deepEqual(again.json.package.outcomeCompetencies, [["character"], []]);
    assert.equal(again.json.package.challenge.answer, 2);
    assert.equal(again.json.package.challenge.options.length, 3);
  });

  it("still takes a package without the new fields, as older clients send it", async () => {
    const { storyId, missionId } = await draftStory();
    const res = await savePackage(storyId, {
      taskId: missionId,
      outcomes: ["Be kind"],
      challenge: { prompt: "Which is kind?", options: [{ text: "Sharing" }, { text: "Hiding" }] },
    });
    assert.equal(res.status, 201, JSON.stringify(res.json));
    assert.deepEqual(res.json.package.outcomeCompetencies, []);
    assert.equal(res.json.package.challenge.arabicPrompt, null);
    assert.equal(res.json.package.challenge.options[0].arabicText, null);
    assert.equal(res.json.package.challenge.answer, null);
  });

  it("refuses an answer that is not a choice, an unknown competency, or too many competencies", async () => {
    const { storyId, missionId } = await draftStory();
    for (const body of [
      complete(missionId, { challenge: challenge({ answer: 2 }) }),
      complete(missionId, { challenge: challenge({ answer: -1 }) }),
      complete(missionId, { challenge: challenge({ answer: "0" }) }),
      complete(missionId, { outcomeCompetencies: [["science"], ["faith"]] }),
      complete(missionId, { outcomeCompetencies: ["faith", "faith", "faith"] }),
    ]) {
      const res = await savePackage(storyId, body);
      assert.equal(res.status, 400, JSON.stringify(res.json));
    }
  });

  it("lists everything missing before the story can go to review, with where to fix it", async () => {
    const { storyId, missionId } = await draftStory({ arabic: { title: null }, level: undefined });

    const noPackage = await send(storyId);
    assert.equal(noPackage.status, 409, JSON.stringify(noPackage.json));
    // The task is optional; with one, the outcomes are not
    const codes = (res) => res.json.problems.map((p) => p.code);
    assert.ok(!codes(noPackage).some((code) => /mission|outcome/.test(code)));
    await savePackage(storyId, { taskId: missionId, outcomes: [] });
    assert.ok(codes(await send(storyId)).includes("outcome_missing"));

    await savePackage(
      storyId,
      complete(missionId, {
        outcomeCompetencies: [["character"], []],
        challenge: challenge({
          arabicPrompt: null,
          options: [{ text: "Yes", arabicText: "نعم" }, { text: "No" }],
          answer: null,
        }),
      }),
    );
    const res = await send(storyId);
    assert.equal(res.status, 409, JSON.stringify(res.json));
    const found = res.json.problems.map((p) => `${p.part}:${p.code}`);
    assert.deepEqual(found.sort(), [
      "package:challenge_answer_missing",
      "package:challenge_arabic_choice_missing",
      "package:challenge_arabic_missing",
      "package:outcome_competency_missing",
      "story:arabic_title_missing",
      "story:level_missing",
    ]);
    // Nothing was sent
    assert.equal((await read(storyId)).json.content.status, "draft");
  });

  it("needs a day for the second mission but not for the story mission", async () => {
    const { storyId, missionId } = await draftStory();
    const secondId = (
      await create(mission({ title: "Thank someone", domain: "character", pillars: ["character"] }))
    ).json.content._id;
    await savePackage(storyId, complete(missionId, { secondTaskId: secondId }));

    const res = await send(storyId);
    assert.equal(res.status, 409, JSON.stringify(res.json));
    assert.deepEqual(
      res.json.problems.map((p) => `${p.part}:${p.code}`),
      ["second:task_date_missing"],
    );
  });

  it("sends the story and its missions to review together", async () => {
    const { storyId, missionId } = await draftStory();
    const secondId = (
      await create(
        mission({
          title: "Thank someone",
          domain: "character",
          pillars: ["character"],
          taskDate: "2026-12-22",
        }),
      )
    ).json.content._id;
    await savePackage(storyId, complete(missionId, { secondTaskId: secondId }));

    const res = await send(storyId);
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.equal(res.json.story.status, "in_review");
    assert.ok(res.json.story.submittedAt);
    for (const id of [storyId, missionId, secondId]) {
      assert.equal((await read(id)).json.content.status, "in_review", id);
    }

    // Once sent, it cannot be sent again
    const twice = await send(storyId);
    assert.equal(twice.status, 409, JSON.stringify(twice.json));
  });

  it("goes without a challenge, which is optional", async () => {
    const { storyId, missionId } = await draftStory();
    await savePackage(storyId, complete(missionId, { challenge: undefined }));
    const res = await send(storyId);
    assert.equal(res.status, 200, JSON.stringify(res.json));
  });

  it("answers 404 for a story that does not exist and refuses other roles", async () => {
    const missing = await send("0123456789abcdef01234567");
    assert.equal(missing.status, 404, JSON.stringify(missing.json));

    const { storyId } = await draftStory();
    const reviewer = await makeStaff("reviewer");
    const refused = await send(storyId, reviewer.token);
    assert.equal(refused.status, 403, JSON.stringify(refused.json));

    const anonymous = await api(`/stories/${storyId}/submit-review`, { method: "PATCH" });
    assert.equal(anonymous.status, 401, JSON.stringify(anonymous.json));
  });
});
