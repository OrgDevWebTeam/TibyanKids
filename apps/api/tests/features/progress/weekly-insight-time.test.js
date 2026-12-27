// The minutes of the weekly report and of its recommended activities (docs/contracts/weekly-report.md).
// The rules of a sitting are in tests/features/progress/learning-time.test.js.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { startTestApp, stopTestApp, api, registerParent, createChild } from "../../helpers/api.js";
import ArabicAttempt from "../../../src/features/arabic/models/ArabicAttempt.js";
import Assessment from "../../../src/features/placement/models/Assessment.js";
import Child from "../../../src/features/children/models/Child.js";
import Content from "../../../src/features/content/models/Content.js";
import ParentObservation from "../../../src/features/children/models/ParentObservation.js";
import Progress from "../../../src/features/progress/models/Progress.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import TaskAssignment from "../../../src/features/tasks/models/TaskAssignment.js";
import WeeklyInsight from "../../../src/features/progress/models/WeeklyInsight.js";
import { addDays } from "../../../src/shared/days.js";
import { generateWeeklyInsight } from "../../../src/features/progress/services/weeklyInsights.js";
import { previousWeek } from "../../../src/shared/weeks.js";

const { from: FROM } = previousWeek();
const MINUTE = 60 * 1000;
const oid = () => new mongoose.Types.ObjectId();

/** An instant of the week: the day 0 to 6, and minutes after 12:00. */
const at = (day, minutes = 0) =>
  new Date(new Date(`${addDays(FROM, day)}T12:00:00Z`).getTime() + minutes * MINUTE);

describe("the minutes of the weekly report", () => {
  let parent;
  let child;

  before(startTestApp);
  after(stopTestApp);

  beforeEach(async () => {
    await Content.deleteMany({});
    parent = await registerParent();
    child = await activeChild();
  });

  async function activeChild() {
    const made = await createChild(parent.token);
    const body = { childId: made.id, status: "granted", policyVersion: "v1" };
    assert.equal(
      (await api("/consents", { method: "POST", token: parent.token, body })).status,
      201,
    );
    return Child.findById(made.id);
  }
  const insert = async (Model, fields, c = child) =>
    (await Model.collection.insertOne({ familyId: c.familyId, childId: c._id, ...fields }))
      .insertedId;
  const content = async (fields) =>
    (
      await Content.collection.insertOne({
        title: "Practice",
        type: "lesson",
        status: "published",
        ageBand: child.ageBand,
        domain: "arabic",
        language: "ar",
        level: 1,
        estimatedMinutes: 8,
        competencies: [oid()],
        reviewedBy: oid(),
        approvedAt: at(0),
        ...fields,
      })
    ).insertedId;
  const recite = (when, c, more) =>
    insert(
      QuranAttempt,
      { clientAttemptId: randomUUID(), surah: 1, ayah: 1, createdAt: when, ...more },
      c,
    );
  const make = () => generateWeeklyInsight(child._id, { from: FROM, timeZone: "UTC" });
  const insight = async () => {
    const res = await api(`/children/${child._id}/insights/weekly`, { token: parent.token });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    return res.json.insight;
  };

  it("adds up recitations, Arabic, lessons, family tasks and the placement test", async () => {
    // Day 0: a sitting of Quran and Arabic together, 12:00 to 12:06 → 7 minutes
    await recite(at(0));
    await insert(ArabicAttempt, { clientAttemptId: randomUUID(), createdAt: at(0, 3) });
    await recite(at(0, 6), child, { teacherDecision: "poor_audio" });
    // Day 2: a lesson of 8 minutes
    const contentId = await content({});
    await insert(Progress, { contentId, status: "completed", completedAt: at(2) });
    // Day 3: a family task of 10 minutes the parent saw
    const taskId = await content({ type: "task", estimatedMinutes: 10 });
    const assignmentId = await insert(TaskAssignment, { taskId, completedAt: at(3) });
    await insert(ParentObservation, { assignmentId, status: "independent", createdAt: at(3) });
    // Day 4: a placement test left open for 3 hours → 15 minutes
    await insert(Assessment, { status: "completed", startedAt: at(4), completedAt: at(4, 180) });

    await make();
    const { days, ...rest } = (await insight()).learningTime;
    assert.deepEqual(
      days.map((day) => day.minutes),
      [7, 0, 8, 10, 15, 0, 0],
    );
    assert.equal(days[0].date, FROM);
    assert.deepEqual(rest, { totalMinutes: 40, learningDays: 4, averageMinutes: 10 });
  });

  it("leaves out what did not happen, other weeks and other children", async () => {
    await recite(at(1));
    const taskId = await content({ type: "task" });
    const assignmentId = await insert(TaskAssignment, { taskId, completedAt: at(2) });
    await insert(ParentObservation, { assignmentId, status: "not_observed", createdAt: at(2) });
    await insert(Progress, { contentId: await content({}), status: "in_progress" });
    await recite(at(-1));
    await recite(at(7));
    await recite(at(3), await activeChild());

    await make();
    const { learningTime } = await insight();
    assert.deepEqual([learningTime.totalMinutes, learningTime.learningDays], [1, 1]);
  });

  it("counts a lesson whose content is gone as no minutes, and still answers", async () => {
    await insert(Progress, { contentId: oid(), status: "completed", completedAt: at(0) });
    await make();
    assert.equal((await insight()).learningTime.averageMinutes, 0);
  });

  it("gives the length and subject of a recommended activity", async () => {
    const taskId = await content({ type: "task", domain: "character", estimatedMinutes: 5 });
    await recite(at(0));
    const report = await make();
    assert.equal(report.recommendedActions.length, 1);

    const [action] = (await insight()).recommendedActions;
    assert.equal(action.contentId, String(taskId));
    assert.deepEqual([action.minutes, action.domain], [5, "character"]);
    assert.ok(action.en && action.ar);

    // Nothing new is saved, so a report from before this has them too
    const saved = await WeeklyInsight.findById(report._id).lean();
    assert.equal(saved.learningTime, undefined);
    assert.equal(saved.recommendedActions[0].minutes, undefined);

    await Content.deleteMany({});
    const [gone] = (await insight()).recommendedActions;
    assert.deepEqual([gone.minutes, gone.domain], [null, null]);
    assert.deepEqual(gone.competencies, []);
  });

  it("gives nothing to another family", async () => {
    await recite(at(0));
    await make();
    const other = await registerParent();
    const res = await api(`/children/${child._id}/insights/weekly`, { token: other.token });
    assert.equal(res.status, 404);
    assert.equal(res.json.insight, undefined);
  });
});
