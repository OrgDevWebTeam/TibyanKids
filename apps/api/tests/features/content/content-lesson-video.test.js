import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import {
  startTestApp,
  stopTestApp,
  api,
  makeStaff,
  registerParent,
  createChild,
} from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Child from "../../../src/features/children/models/Child.js";
import Content from "../../../src/features/content/models/Content.js";
import Progress from "../../../src/features/progress/models/Progress.js";
import StoryTask from "../../../src/features/tasks/models/StoryTask.js";
import TaskAssignment from "../../../src/features/tasks/models/TaskAssignment.js";

// Add content · Faith and Manners: questions at a moment of the video, a lesson that is only a
// video, and the mission a lesson can end with. And taking content back from review to edit it.
const w = (en, ar = en) => ({ en, ar });
const question = (code, more = {}) => ({
  code,
  prompt: w("Which one?", "أيّها؟"),
  choices: ["a", "b", "c", "d"].map((letter) => ({ code: letter, label: w(letter) })),
  answer: "d",
  ...more,
});
const VIDEO = {
  storageKey: randomUUID(),
  mimeType: "video/mp4",
  size: 1000,
  fileName: "kind.mp4",
  durationSeconds: 60,
  status: "ready",
  uploadedAt: new Date(),
};
const mission = { title: w("Say salam", "ألق السلام"), task: w("Greet your family.", "سلّم.") };

describe("Faith and Manners lessons with a video", () => {
  let author;
  let reviewer;
  let parent;
  let child;

  before(startTestApp);
  after(stopTestApp);
  beforeEach(async () => {
    await Promise.all([
      Content.deleteMany({}),
      Progress.deleteMany({}),
      TaskAssignment.deleteMany({}),
      StoryTask.deleteMany({}),
    ]);
    author = await makeStaff("content_admin");
    reviewer = await makeStaff("reviewer");
    parent = await registerParent();
    child = await createChild(parent.token);
    await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child._id, status: "granted", policyVersion: "v1" },
    });
  });

  const lesson = (more = {}) => ({
    title: "Kind words",
    type: "lesson",
    ageBand: "9-11", // createChild makes a nine-year-old
    level: "beginner",
    language: "en",
    domain: "character",
    pillars: ["character"],
    arabic: { title: "كلمات لطيفة" },
    manners: { place: "home", situation: w("Sad", "حزين"), goodManner: w("Listen", "استمع") },
    ...more,
  });
  const questions = (...list) => ({ format: "character", title: w("Kind words"), questions: list });
  const patch = (id, path, token, body) =>
    api(`/content/${id}${path}`, { method: "PATCH", token, body });
  const make = async (more) => {
    const res = await api("/content", { method: "POST", token: author.token, body: lesson(more) });
    assert.equal(res.status, 201, JSON.stringify(res.json));
    return res.json.content._id;
  };
  const publish = async (id) => {
    assert.equal((await patch(id, "/submit-review", author.token)).status, 200);
    const { today } = (await api(`/content/${id}`, { token: reviewer.token })).json;
    assert.equal((await patch(id, "/approve", reviewer.token, { publishDate: today })).status, 200);
    assert.equal((await patch(id, "/publish", reviewer.token)).status, 200);
  };
  const forChild = (path, method = "GET", body) =>
    api(`/children/${child._id}${path}`, { method, token: parent.token, body });
  const open = async () => (await forChild("/character/lesson")).json.lesson;

  it("gives the child four choices and the second the video stops at, never the answer", async () => {
    const id = await make({ material: questions(question("q1", { at: 12.5 }), question("q2")) });
    await Content.updateOne({ _id: id }, { $set: { video: VIDEO } });
    await publish(id);

    const got = await open();
    assert.deepEqual(got.video, { durationSeconds: 60 });
    assert.deepEqual(
      got.questions.map((item) => [item.at, item.choices.length, item.answer]),
      [
        [12.5, 4, undefined],
        [undefined, 4, undefined],
      ],
    );
    assert.equal((await open()).id, id);
  });

  it("refuses a moment before the start of the video", async () => {
    const res = await api("/content", {
      method: "POST",
      token: author.token,
      body: lesson({ material: questions(question("q1", { at: -1 })) }),
    });
    assert.equal(res.status, 400);
  });

  it("finishes a lesson that is only a video, once, with its XP", async () => {
    const id = await make();
    await Content.updateOne({ _id: id }, { $set: { video: VIDEO } });
    await publish(id);

    const got = await open();
    assert.deepEqual(got.questions, []);
    assert.equal(got.title.en, "Kind words");
    const done = () => forChild("/character/lesson/complete", "POST", { lessonId: id });
    const first = await done();
    assert.equal(first.status, 200, JSON.stringify(first.json));
    assert.ok(first.json.reward.xp > 0);
    assert.equal((await done()).json.reward.xp, 0);
    // Every lesson done, the child stays on the level until a teacher moves them up (Mousa,
    // 2026-12-27), and plays the lesson again
    assert.equal((await open())?.id, String(id));
    // Never placed, so never saved: beginner
    assert.equal((await Child.findById(child._id ?? child.id).lean()).level ?? null, null);
  });

  it("does not finish a lesson with questions that way, nor another planet's", async () => {
    const id = await make({ material: questions(question("q1")) });
    await Content.updateOne({ _id: id }, { $set: { video: VIDEO } });
    await publish(id);
    for (const planet of ["character", "faith"]) {
      const res = await forChild(`/${planet}/lesson/complete`, "POST", { lessonId: id });
      assert.equal(res.status, 404);
    }
    assert.equal(await Progress.countDocuments(), 0);
  });

  it("gives the lesson's mission when it is finished, and the parent confirms it", async () => {
    const id = await make({ material: questions(question("q1")), mission });
    await publish(id);
    // Three open tasks do not keep the lesson's own mission away
    for (let i = 0; i < 3; i += 1)
      await TaskAssignment.create({
        familyId: child.familyId,
        childId: child._id,
        taskId: new mongoose.Types.ObjectId(),
      });
    const { code } = (await open()).questions[0];
    const right = await forChild(`/character/questions/${code}/answer`, "POST", {
      clientAttemptId: randomUUID(),
      choice: "d",
    });
    assert.equal(right.json.attempt.correct, true);

    const { task } = (
      await forChild("/tasks/after-planet", "POST", { domain: "character", lessonId: id })
    ).json;
    assert.equal(task.task.title, "Say salam");
    assert.equal(task.task.arabicTitle, "ألق السلام");
    assert.deepEqual(task.task.text, mission.task);
    assert.equal(task.link, null);
    assert.equal(task.reasonRule, "RULE_LESSON_MISSION");

    const seen = await forChild(`/tasks/${task.id}/observe`, "POST", { status: "independent" });
    assert.equal(seen.status, 201);
    assert.equal(await TaskAssignment.countDocuments({ taskId: id }), 1);
  });

  it("needs the whole mission before review, shows it to the reviewer and hides it from readers", async () => {
    const id = await make({ mission: { title: w("Say salam"), task: { en: "Greet" } } });
    const refused = await patch(id, "/submit-review", author.token);
    assert.equal(refused.status, 409);
    assert.deepEqual(
      refused.json.problems.map(({ code }) => code),
      ["mission_missing"],
    );
    assert.equal((await patch(id, "", author.token, { mission })).status, 200);
    await publish(id);
    const { texts } = (await api(`/content/${id}`, { token: reviewer.token })).json;
    assert.equal(texts.find(({ key }) => key === "mission.title").ar, "ألق السلام");
    const read = (await api(`/content/${id}`, { token: parent.token })).json.content;
    assert.equal(read.mission, undefined);

    const next = await api(`/content/${id}/new-version`, { method: "POST", token: author.token });
    assert.deepEqual(next.json.content.mission, mission);
  });

  it("keeps the mission off everything but a planet lesson", async () => {
    const res = await api("/content", {
      method: "POST",
      token: author.token,
      body: { title: "Tidy", type: "task", ageBand: "6-8", domain: "character", mission },
    });
    assert.equal(res.status, 400);
  });

  describe("taking content back from review", () => {
    it("makes waiting and approved content a draft without its approval", async () => {
      for (const approved of [false, true]) {
        const id = await make({ material: questions(question("q1")) });
        await patch(id, "/submit-review", author.token);
        if (approved) {
          const { today } = (await api(`/content/${id}`, { token: reviewer.token })).json;
          await patch(id, "/approve", reviewer.token, { publishDate: today });
        }
        assert.equal((await patch(id, "", author.token, { title: "New" })).status, 409);
        const back = await patch(id, "/withdraw", author.token);
        assert.equal(back.status, 200, JSON.stringify(back.json));
        assert.equal(back.json.content.status, "draft");
        const saved = await Content.findById(id).lean();
        assert.equal(saved.approvedAt, undefined);
        assert.equal(saved.reviewedBy, undefined);
        assert.equal(saved.reviewRequired, true);
        // A reviewer who still has it open cannot let it through
        assert.equal((await patch(id, "/publish", reviewer.token)).status, 409);
        assert.equal((await patch(id, "", author.token, { title: "New" })).status, 200);
        assert.equal((await patch(id, "/submit-review", author.token)).status, 200);
        assert.equal(
          await AuditEvent.countDocuments({ targetId: id, "meta.reason": "withdrawn" }),
          1,
        );
      }
    });

    it("leaves published content alone, and is only for the content team", async () => {
      const id = await make({ material: questions(question("q1")) });
      assert.equal((await patch(id, "/withdraw", reviewer.token)).status, 403);
      assert.equal((await patch(id, "/withdraw", parent.token)).status, 403);
      await publish(id);
      assert.equal((await patch(id, "/withdraw", author.token)).status, 409);
      assert.equal((await Content.findById(id)).status, "published");
    });

    it("brings a story back with its missions", async () => {
      const base = { ageBand: "6-8", language: "en", createdBy: author.id, status: "in_review" };
      const story = await Content.create({
        ...base,
        title: "A story",
        type: "story",
        domain: "future_skills",
      });
      const task = await Content.create({
        ...base,
        title: "Do it",
        type: "task",
        domain: "future_skills",
      });
      await StoryTask.create({ storyId: story._id, taskId: task._id, createdBy: author.id });
      assert.equal((await patch(story.id, "/withdraw", author.token)).status, 200);
      assert.equal((await Content.findById(task._id)).status, "draft");
    });
  });

  it("opens the lesson's video to the child's own age only", async () => {
    const id = await make();
    await Content.updateOne({ _id: id }, { $set: { video: VIDEO } });
    await publish(id);
    await Content.updateOne({ _id: id }, { $set: { ageBand: "12-14" } });
    const res = await forChild("/character/lesson/complete", "POST", { lessonId: id });
    assert.equal(res.status, 404);
  });
});
