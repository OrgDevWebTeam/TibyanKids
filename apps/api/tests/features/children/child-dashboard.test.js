import { approvalBody, scheduleToday } from "../../helpers/schedule.js";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";
import TeacherNote from "../../../src/features/teaching/models/TeacherNote.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import { mealsFor } from "../../../src/features/tasks/services/taskMeals.js";
import Child from "../../../src/features/children/models/Child.js";
import FaithAttempt from "../../../src/features/content/models/FaithAttempt.js";
import Content from "../../../src/features/content/models/Content.js";
import ContentReport from "../../../src/features/content/models/ContentReport.js";
import Competency from "../../../src/features/progress/models/Competency.js";
import Progress from "../../../src/features/progress/models/Progress.js";
import TaskAssignment from "../../../src/features/tasks/models/TaskAssignment.js";
import ParentObservation from "../../../src/features/children/models/ParentObservation.js";
import RewardEvent from "../../../src/features/progress/models/RewardEvent.js";

const oid = () => new mongoose.Types.ObjectId();
const words = { ar: "ar", en: "en" };
const question = (code) => ({
  code,
  prompt: words,
  audioUrl: "https://example.org/lesson.mp3",
  choices: ["a", "b"].map((code) => ({ code, label: words })),
  answer: "a",
});
const material = { format: "faith", title: words, questions: [question("one"), question("two")] };
const fields = {
  title: "Lesson",
  domain: "faith",
  type: "lesson",
  level: "beginner", // the level of a child without a placement test (src/features/progress/services/childLevel.js)
  estimatedMinutes: 5,
  ageBand: "9-11",
  material,
};
describe("Child Dashboard", () => {
  let parent, other, admin, reviewer, child, sibling, token;
  before(async () => {
    await startTestApp();
    await Promise.all([
      Progress.init(),
      RewardEvent.init(),
      FaithAttempt.init(),
      ContentReport.init(),
    ]);
    parent = await registerParent();
    other = await registerParent();
    admin = await makeStaff("content_admin");
    reviewer = await makeStaff("reviewer");
    async function make(name) {
      const created = await createChild(parent.token, { name });
      const consent = await api("/consents", {
        token: parent.token,
        method: "POST",
        body: { childId: created.id, status: "granted", policyVersion: "v1" },
      });
      assert.equal(consent.status, 201);
      return Child.findById(created.id);
    }
    child = await make("Sara");
    sibling = await make("Omar");
    const qr = await api("/children/" + child.id + "/child-login", {
      method: "POST",
      token: parent.token,
    });
    const auth = await api("/auth/child-login", { method: "POST", body: { code: qr.json.code } });
    assert.equal(auth.status, 200);
    token = auth.json.token;
  });
  after(stopTestApp);
  const call = (path, method = "GET", body, auth = token, id = child.id) =>
    api("/children/" + id + path, { method, token: auth, body });
  const insert = async (fields) => {
    const _id = oid();
    await Content.collection.insertOne({
      _id,
      version: 1,
      competencies: [],
      pillars: ["character"],
      rootId: _id,
      title: "Item",
      ageBand: child.ageBand,
      status: "published",
      type: "story",
      domain: "character",
      level: "beginner",
      ...fields,
    });
    return String(_id);
  };
  const scope = () => ({ childId: child._id, familyId: child.familyId });

  it("requires consent and authentication for the new writes", async () => {
    const pending = await createChild(other.token);
    for (const [path, method, body] of [
      ["/pet", "PUT", { pet: "cat" }],
      ["/faith/questions/q/answer", "POST", { clientAttemptId: randomUUID(), choice: "a" }],
      ["/faith/lesson", "GET"],
      ["/planet-progress", "GET"],
    ]) {
      assert.equal((await call(path, method, body, other.token, pending.id)).status, 403);
      assert.equal((await api("/children/" + child.id + path, { method, body })).status, 401);
    }
  });
  it("keeps the selected pet across devices and protects all new routes", async () => {
    assert.equal((await call("")).json.child.pet, null);
    for (const pet of ["rabbit", "cat", "dog", "bird"]) {
      assert.equal((await call("/pet", "PUT", { pet })).status, 200);
      assert.equal((await call("", "GET", undefined, parent.token)).json.child.pet, pet);
    }
    for (const body of [{ pet: "snake" }, { pet: "bird", name: "Other" }])
      assert.equal((await call("/pet", "PUT", body)).status, 400);
    await TeacherNote.collection.insertOne({
      ...scope(),
      status: "closed",
      attemptId: oid(),
      comment: "Parent only",
      decidedAt: new Date(),
      decidedBy: oid(),
      surah: 112,
      ayah: 1,
      decision: "accepted",
    });
    const qr = await call("/quran-progress");
    assert.equal(qr.status, 200);
    assert.deepEqual(qr.json.progress.reviews, []);
    const parentView = await call("/quran-progress", "GET", undefined, parent.token);
    assert.equal(parentView.json.progress.reviews[0].comment, "Parent only");
    for (const [path, method, body] of [
      ["/pet", "PUT", { pet: "dog" }],
      ["/planet-progress"],
      ["/quran-progress"],
      ["/faith/lesson"],
      ["/faith/questions/q/answer", "POST", { clientAttemptId: randomUUID(), choice: "a" }],
      ["/placement", "POST", { track: "arabic" }],
    ]) {
      assert.equal((await call(path, method, body, token, sibling.id)).status, 403, path);
      assert.equal((await call(path, method, body, other.token)).status, 404, path);
    }
  });

  it("resumes the placement test at its open item, without marking", async () => {
    const start = () => call("/placement", "POST", { track: "arabic" });
    const { placement } = (await start()).json;
    const answer = ({ id, item }, choice = item.choices[0].id) =>
      call("/placement/" + id + "/answers", "POST", { code: item.code, choice });
    assert.equal((await answer(placement, "z")).status, 400);
    const next = await answer(placement);
    assert.equal(next.status, 200);
    const resumed = (await start()).json.placement;
    assert.deepEqual(resumed, next.json.placement);
    assert.notEqual(resumed.item.code, placement.item.code);
    assert.deepEqual([resumed.status, resumed.score], ["in_progress", undefined]);
  });

  const observe = (task, status = "independent", clientObservationId = randomUUID()) =>
    call("/tasks/" + task.id + "/observe", "POST", { status, clientObservationId }, parent.token);

  // The day's XP has a limit: what the parent confirmed here must not use up the next tests' XP
  const forgetXp = () =>
    Promise.all([
      ParentObservation.deleteMany(scope()),
      RewardEvent.deleteMany({ ...scope(), source: "family_task" }),
    ]);

  it("feeds the pet once when the parent confirms, and the child cannot confirm", async () => {
    const assign = async () =>
      TaskAssignment.create({ ...scope(), taskId: await insert({ type: "task" }) });
    const first = await assign(),
      second = await assign(),
      third = await assign();
    const initial = (await call("/tasks")).json;
    assert.deepEqual(initial.meals, { eaten: 0, total: 3 });
    assert.equal(initial.tasks[0].childDoneAt, null);

    // The child's own login: no "Done" any more, and no way to answer for the parent
    assert.equal((await call("/tasks/" + first.id + "/done", "POST")).status, 403);
    const own = { status: "independent", clientObservationId: randomUUID() };
    assert.equal((await call("/tasks/" + first.id + "/observe", "POST", own)).status, 403);
    // The parent answers how it went: only a suggestion to them is marked done
    const gone = await call("/tasks/" + first.id + "/done", "POST", undefined, parent.token);
    assert.equal(gone.status, 409);

    const id = randomUUID();
    assert.equal((await observe(first, "independent", id)).status, 201);
    assert.equal((await observe(first, "independent", id)).status, 200); // the same answer again
    assert.equal((await observe(second, "reminder")).status, 201);
    assert.equal((await observe(third, "not_observed")).status, 201);

    const list = (await call("/tasks")).json;
    // "Not yet" closes the task without a meal
    assert.deepEqual(list.meals, { eaten: 2, total: 3 });
    const byId = new Map(list.tasks.map((task) => [task.id, task]));
    assert.equal(byId.get(first.id).status, "completed");
    assert.equal(byId.get(first.id).childDoneAt, byId.get(first.id).completedAt);
    assert.equal(byId.get(third.id).childDoneAt, null);

    const tomorrow = new Date(Date.now() + 26 * 60 * 60 * 1000);
    assert.deepEqual(await mealsFor(child, tomorrow), { eaten: 0, total: 0 });
    assert.deepEqual(await mealsFor(sibling), { eaten: 0, total: 0 });
    await forgetXp();
  });

  it("has a meal for every task of the day, also when they finish together", async () => {
    const tasks = await Promise.all(
      [1, 2, 3, 4].map(async () =>
        TaskAssignment.create({ ...scope(), taskId: await insert({ type: "task" }) }),
      ),
    );
    const responses = await Promise.all(tasks.map((task) => observe(task)));
    for (const reply of responses) assert.equal(reply.status, 201, JSON.stringify(reply.json));
    assert.deepEqual((await call("/tasks")).json.meals, { eaten: 6, total: 7 });
    await forgetXp();
  });
  it("allows QR story and lesson reports scoped to age and keeps reporter identity private", async () => {
    const report = (id) =>
      api("/content/" + id + "/reports", { method: "POST", token, body: { reason: "incorrect" } });
    for (const fields of [
      { ageBand: "6-8" },
      { type: "task" },
      // Only the Faith and Manners lessons have a video and its ⋯
      { type: "lesson", domain: "arabic" },
      { type: "lesson", domain: "quran" },
      { status: "draft" },
      { status: "archived" },
    ])
      assert.equal((await report(await insert(fields))).status, 404);
    const id = await insert({});
    const res = await report(id);
    assert.equal(res.status, 201, JSON.stringify(res.json));
    assert.equal((await report(id)).status, 409);
    for (const domain of ["faith", "character"])
      assert.equal((await report(await insert({ type: "lesson", domain }))).status, 201);
    const list = await api("/content/reports", { token: reviewer.token });
    const row = list.json.reports.find((r) => r.id === res.json.report.id);
    assert.equal(row.reporterRole, "child");
    for (const key of ["familyId", "reporterId", "childId"]) assert.equal(row[key], undefined);
  });

  it("serves only approved authored Faith questions, pins a lesson, grades once and counts progress", async () => {
    const lesson = () => call("/faith/lesson");
    const unapproved = await insert({ ...fields, approvedAt: null, reviewedBy: null });
    assert.equal(
      (await api("/content/" + unapproved + "?childId=" + child.id, { token })).status,
      404,
    );
    await insert({ ...fields, reviewedBy: oid(), approvedAt: new Date(), ageBand: "6-8" });
    assert.deepEqual((await lesson()).json, { lesson: null });
    const competency = await Competency.create({ domain: "faith", code: "F-TEST", name: words });
    const create = (body, auth = admin.token) =>
      api("/content", {
        token: auth,
        method: "POST",
        body: { ...fields, competencies: [competency.id], ...body },
      });
    assert.equal((await create({}, token)).status, 403);
    assert.equal(
      (await create({ material: { ...material, questions: [{ ...question("q"), answer: "x" }] } }))
        .status,
      400,
    );
    const unsafeAudio = { ...question("invalid"), audioUrl: "javascript:void(0)" };
    assert.equal(
      (await create({ material: { ...material, questions: [unsafeAudio] } })).status,
      400,
    );
    const created = await create({});
    assert.equal(created.status, 201, JSON.stringify(created.json));
    const id = created.json.content._id;
    const patch = (step, who) =>
      api("/content/" + id + "/" + step, {
        token: who.token,
        body: step === "approve" ? approvalBody() : undefined,
        method: "PATCH",
      });
    assert.equal((await lesson()).json.lesson, null);
    for (const [step, who] of [
      ["submit-review", admin],
      ["approve", reviewer],
      ["publish", admin],
    ]) {
      if (step === "approve") {
        const review = await api("/content/" + id, { token: reviewer.token });
        assert.equal(
          review.json.content.material.questions[0].audioUrl,
          material.questions[0].audioUrl,
        );
      }
      if (step === "publish") await scheduleToday(id, reviewer);
      const result = await patch(step, who);
      assert.equal(result.status, 200, JSON.stringify(result.json));
    }
    const first = (await lesson()).json.lesson;
    assert.equal(first.id, id);
    assert.deepEqual(first.title, words);
    assert.deepEqual(first.value, words);
    assert.equal(first.questions[0].audioUrl, material.questions[0].audioUrl);
    assert.deepEqual(first.questions[0].choices[0], {
      code: "a",
      label: words,
      id: "a",
      ar: words.ar,
      en: words.en,
    });
    assert.equal(first.questions[0].answer, undefined);
    for (const path of ["/content", "/content/" + id]) {
      const read = await api(path + "?childId=" + child.id, { token });
      assert.equal(read.status, 200);
      assert.equal(JSON.stringify(read.json).includes('"answer":'), false);
    }
    const next = await insert({
      ...fields,
      level: "beginner",
      reviewedBy: oid(),
      approvedAt: new Date(),
    });
    assert.equal((await lesson()).json.lesson.id, id);
    const [one, two] = first.questions;
    const answer = (q, choice = "a", clientAttemptId = randomUUID()) =>
      call("/faith/questions/" + q.code + "/answer", "POST", { choice, clientAttemptId });
    assert.equal((await answer(one, "z")).status, 400);
    assert.equal((await answer(one, "a", "invalid")).status, 400);
    assert.equal((await answer({ code: "missing" })).status, 404);
    assert.deepEqual((await answer(one, "b")).json, {
      attempt: { correct: false },
      reward: { xp: 0 },
    });
    const attempt = randomUUID();
    const responses = await Promise.all(Array.from({ length: 4 }, () => answer(one, "a", attempt)));
    for (const reply of responses) assert.equal(reply.status, 200, JSON.stringify(reply.json));
    assert.equal(
      responses.reduce((sum, r) => sum + r.json.reward.xp, 0),
      5,
    );
    assert.equal(await FaithAttempt.countDocuments({ clientAttemptId: attempt }), 1);
    assert.equal((await answer(one, "b", attempt)).status, 409);
    assert.equal((await answer(one)).json.reward.xp, 0);
    assert.equal((await lesson()).json.lesson.id, id);
    assert.equal((await answer(two)).json.reward.xp, 5);
    assert.equal((await lesson()).json.lesson.id, next);
    assert.equal((await answer(one, "a", attempt)).json.reward.xp, 0);
    await call("/rewards");
    assert.equal(await RewardEvent.countDocuments({ ...scope(), source: "faith_question" }), 2);
    assert.equal(await RewardEvent.countDocuments({ ...scope(), source: "activity" }), 0);
    assert.deepEqual((await call("/planet-progress")).json.progress.faith, {
      completed: 1,
      total: 2,
    });
  });

  it("serves Character lessons with their value, and grades them apart from Faith", async () => {
    const lesson = () => call("/character/lesson");
    assert.deepEqual((await lesson()).json, { lesson: null });
    const kindness = await Competency.create({
      domain: "character",
      code: "C-KIND",
      name: { ar: "اللطف", en: "Kindness" },
    });
    const characterFields = {
      ...fields,
      domain: "character",
      ageBand: child.ageBand,
      competencies: [kindness.id],
      material: { ...material, format: "character" },
    };
    const wrongDomain = await api("/content", {
      token: admin.token,
      method: "POST",
      body: { ...characterFields, domain: "faith" },
    });
    assert.equal(wrongDomain.status, 400);
    const created = await api("/content", {
      token: admin.token,
      method: "POST",
      body: characterFields,
    });
    assert.equal(created.status, 201, JSON.stringify(created.json));
    const id = created.json.content._id;
    for (const [step, who] of [
      ["submit-review", admin],
      ["approve", reviewer],
      ["publish", admin],
    ]) {
      // Content is published only once it has a date (#211)
      if (step === "publish") await scheduleToday(id, reviewer);
      const result = await api("/content/" + id + "/" + step, {
        token: who.token,
        body: step === "approve" ? approvalBody() : undefined,
        method: "PATCH",
      });
      assert.equal(result.status, 200, JSON.stringify(result.json));
    }
    // A plain Character lesson (no questions) is not played on the planet, nor counted.
    await insert({ type: "lesson" });
    const served = (await lesson()).json.lesson;
    assert.equal(served.id, id);
    assert.deepEqual(served.value, { ar: "اللطف", en: "Kindness" });
    assert.equal(served.questions[0].answer, undefined);
    assert.deepEqual((await call("/planet-progress")).json.progress.character, {
      completed: 0,
      total: 1,
    });
    const answer = (q, choice = "a") =>
      call("/character/questions/" + q.code + "/answer", "POST", {
        choice,
        clientAttemptId: randomUUID(),
      });
    // A Faith question code is not a Character question.
    assert.equal((await answer({ code: "missing" })).status, 404);
    assert.deepEqual((await answer(served.questions[0], "b")).json, {
      attempt: { correct: false },
      reward: { xp: 0 },
    });
    for (const q of served.questions) assert.equal((await answer(q)).json.reward.xp, 5);
    // A published lesson stays: it can be played again, with nothing to earn a second time
    assert.equal((await lesson()).json.lesson.id, id);
    assert.deepEqual((await answer(served.questions[0], "b")).json.attempt, { correct: false });
    for (const q of served.questions) {
      assert.deepEqual((await answer(q)).json, { attempt: { correct: true }, reward: { xp: 0 } });
    }
    assert.deepEqual((await call("/planet-progress")).json.progress.character, {
      completed: 1,
      total: 1,
    });
    assert.equal(await RewardEvent.countDocuments({ ...scope(), source: "character_question" }), 2);
    assert.equal(await FaithAttempt.countDocuments({ ...scope(), planet: "character" }), 3);
  });

  it("counts published roots once and uses actual same-day progress on Today", async () => {
    const characterLesson = { type: "lesson", material: { ...material, format: "character" } };
    const old = await insert({ ...characterLesson, status: "archived" });
    await insert({ ...characterLesson, version: 2, rootId: new mongoose.Types.ObjectId(old) });
    await Progress.collection.insertOne({
      ...scope(),
      contentId: new mongoose.Types.ObjectId(old),
      status: "completed",
      completedAt: new Date(),
    });
    const story = await insert({
      type: "story",
      domain: "future_skills",
      material: { format: "video" },
    });
    // The Story planet does not open these, so they are not in its count
    await insert({ type: "story", domain: "character", material: { format: "video" } });
    await insert({ type: "story", domain: "future_skills", material: { format: "file" } });
    const contentId = new mongoose.Types.ObjectId(story);
    await Progress.collection.insertOne({
      ...scope(),
      contentId,
      status: "in_progress",
      updatedAt: new Date(),
    });
    const getRow = async () =>
      (await call("/today")).json.plan.items.find((row) => row.contentId === story);
    assert.equal((await getRow()).done, false);
    await Progress.updateOne(
      { ...scope(), contentId },
      { $set: { status: "completed", completedAt: new Date() } },
    );
    assert.equal((await getRow()).done, true);
    const ayah = async () =>
      (await call("/today")).json.plan.items.find((item) => item.kind === "ayah");
    const row = await ayah();
    assert.equal(row.done, false);
    const { insertedId } = await QuranAttempt.collection.insertOne({
      ...scope(),
      surah: row.surah,
      ayah: row.ayah,
      createdAt: new Date(),
      result: { decision: "accepted" },
      teacherDecision: "error",
    });
    assert.equal((await ayah()).done, false);
    await QuranAttempt.collection.updateOne(
      { _id: insertedId },
      { $set: { teacherDecision: "accepted" } },
    );
    assert.equal((await ayah()).done, true);
    const { progress } = (await call("/planet-progress")).json;
    assert.ok(progress.character.total >= 1);
    assert.equal(progress.character.completed, 2); // this lesson and the one above
    assert.equal(progress.story.completed, 1);
    assert.equal(progress.story.total, 1);
  });

  it("exports the learning state and deletes the child's dashboard records", async () => {
    const view = await api("/families/me/export", { token: parent.token });
    assert.equal(view.status, 200);
    const profile = view.json.children.find((item) => item._id === child.id);
    assert.equal(profile.pet, "bird");
    assert.equal(
      profile.faithLessonId,
      (await Child.findById(child.id).select("+faithLessonId")).faithLessonId.toString(),
    );
    assert.equal(profile.mealRevision, undefined);
    const { data } = view.json;
    assert.ok(data.FaithAttempt.some((a) => a.childId === child.id && a.correct));
    assert.ok(
      data.TaskAssignment.some((a) => a.childId === child.id && a.childDoneAt && a.childDoneMeals),
    );
    assert.ok(data.Progress.some((p) => p.childId === child.id && p.faithLesson));
    assert.ok(
      data.RewardEvent.some((e) => e.childId === child.id && e.source === "faith_question"),
    );
    const deleted = await call("", "DELETE", { confirmName: child.name }, parent.token);
    assert.equal(deleted.status, 200);
    assert.equal(await Child.exists({ _id: child.id }), null);
    for (const model of [FaithAttempt, TaskAssignment, Progress, RewardEvent])
      assert.equal(await model.countDocuments({ childId: child.id }), 0);
    assert.ok(await Child.exists({ _id: sibling.id }));
  });
});
