import Notification from "../../src/Models/Notification.js";
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import Content from "../../src/Models/Content.js";
import TaskAssignment from "../../src/Models/TaskAssignment.js";

import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../helpers/api.js";

import Child from "../../src/Models/Child.js";
import Competency from "../../src/Models/Competency.js";
import EvidenceEvent from "../../src/Models/EvidenceEvent.js";
import Progress from "../../src/Models/Progress.js";
import QuranAttempt from "../../src/Models/QuranAttempt.js";
import WeeklyInsight from "../../src/Models/WeeklyInsight.js";
import { DOMAINS } from "../../src/constants/index.js";

import { generateWeeklyInsight, buildWeeklyInsight } from "../../src/summaries/weeklyInsights.js";

import { weekOf, previousWeek } from "../../src/summaries/weeks.js";

import { addDays } from "../../src/summaries/days.js";

const PERIOD = previousWeek();
const FROM = PERIOD.from;
const TO = PERIOD.to;

const oid = () => new mongoose.Types.ObjectId();

const at = (offset = 0) => new Date(`${addDays(FROM, offset)}T12:00:00Z`);

describe("weekly insights and history (BE-12)", () => {
  let parent;
  let other;
  let child;

  before(async () => {
    await startTestApp();

    parent = await registerParent();
    other = await registerParent();

    await WeeklyInsight.init();
    await Notification.init();
  });

  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [
      WeeklyInsight,
      Notification,
      EvidenceEvent,
      Progress,
      QuranAttempt,
      Content,
      TaskAssignment,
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
      body: {
        childId: made.id,
        status: "granted",
        policyVersion: "v1",
      },
    });

    assert.equal(res.status, 201);

    return Child.findById(made.id);
  }

  const ids = (c) => ({
    familyId: c.familyId,
    childId: c._id,
  });

  const lesson = (c, completedAt) =>
    Progress.collection.insertOne({
      ...ids(c),
      contentId: oid(),
      status: "completed",
      completedAt,
    });

  const recite = (c, createdAt, options = {}) =>
    QuranAttempt.collection.insertOne({
      ...ids(c),
      clientAttemptId: randomUUID(),
      surah: 1,
      ayah: 1,
      createdAt,
      ...options,
    });

  const evidence = (c, occurredAt, sourceId = oid()) =>
    EvidenceEvent.collection.insertOne({
      ...ids(c),
      competencyId: oid(),
      domain: DOMAINS[0],
      sourceType: "activity",
      sourceId,
      result: "met",
      weight: 1,
      occurredAt,
    });

  const familyTask = async (options = {}) => {
    const task = {
      _id: oid(),
      title: "Practice together",
      type: "task",
      status: "published",
      ageBand: child.ageBand,
      domain: DOMAINS[0],
      language: "en",
      level: 1,
      estimatedMinutes: 5,
      competencies: [oid()],
      reviewRequired: true,
      createdBy: oid(),
      reviewedBy: oid(),
      approvedAt: at(0),
      ...options,
    };

    await Content.collection.insertOne(task);
    return task;
  };

  const make = (c = child, options = {}) =>
    generateWeeklyInsight(c._id, {
      from: FROM,
      timeZone: "UTC",
      ...options,
    });

  const weekly = (id = child._id, query = "", token = parent.token) =>
    api(`/children/${id}/insights/weekly${query}`, {
      token,
    });

  const history = (id = child._id, query = "", token = parent.token) =>
    api(`/children/${id}/insights/weekly/history${query}`, { token });

  describe("report generation", () => {
    it("creates one weekly notification for the linked parent", async () => {
      await lesson(child, at(0));

      const report = await make();
      assert.ok(report);

      const notifications = await Notification.find({
        childId: child._id,
        type: "weekly_insight",
      }).lean();

      assert.equal(notifications.length, 1);
      assert.equal(String(notifications[0].userId), String(parent.userId));
      assert.equal(String(notifications[0].weeklyInsightId), String(report._id));
    });

    it("saves the report without a notice when the parent turned the weekly report off", async () => {
      const quiet = await registerParent();
      const theirs = await activeChild(quiet);
      const turn = (weeklyReport) =>
        api("/families/me/notifications", {
          method: "PATCH",
          token: quiet.token,
          body: { weeklyReport },
        });
      assert.equal((await turn(false)).status, 200);
      await lesson(theirs, at(0));
      await lesson(child, at(0));

      assert.ok(await make(theirs));
      assert.ok(await make());
      assert.equal((await weekly(theirs._id, "", quiet.token)).status, 200);
      // The other parent still gets theirs
      const notices = await Notification.find({ type: "weekly_insight" }).lean();
      assert.deepEqual(
        notices.map((notice) => String(notice.userId)),
        [parent.userId],
      );
    });

    it("does not duplicate weekly notifications", async () => {
      await lesson(child, at(0));

      await Promise.all([make(), make()]);
      await make();

      assert.equal(
        await Notification.countDocuments({
          childId: child._id,
          type: "weekly_insight",
        }),
        1,
      );
    });

    it("does not notify when there is no weekly activity", async () => {
      assert.equal(await make(), null);

      assert.equal(
        await Notification.countDocuments({
          childId: child._id,
          type: "weekly_insight",
        }),
        0,
      );
    });

    it("generates a report with sufficient evidence", async () => {
      await evidence(child, at(0));
      await evidence(child, at(0));
      await evidence(child, at(1));

      await lesson(child, at(0));
      await recite(child, at(1));

      const report = await make();

      assert.ok(report);
      assert.equal(report.from, FROM);
      assert.equal(report.to, TO);
      assert.equal(report.evidenceStatus, "sufficient");
      assert.equal(report.message, null);

      assert.equal(report.progress[0].en, "Completed activities: 1");

      assert.equal(report.consistency[0].en, "Active learning days: 2 of 7");
    });

    it("reports limited evidence without unsupported conclusions", async () => {
      await evidence(child, at(0));

      const report = await make();

      assert.ok(report);
      assert.equal(report.evidenceStatus, "limited");
      assert.match(report.message.en, /Limited evidence/);
      assert.equal(report.reinforcement.length, 0);
    });

    it("does not treat repeated evidence from one source as independent evidence", async () => {
      const sourceId = oid();

      await evidence(child, at(0), sourceId);
      await evidence(child, at(1), sourceId);
      await evidence(child, at(2), sourceId);

      const report = await make();

      assert.equal(report.evidenceStatus, "limited");
    });

    it("requires evidence across at least two days", async () => {
      await evidence(child, at(0));
      await evidence(child, at(0));
      await evidence(child, at(0));

      const report = await make();

      assert.equal(report.evidenceStatus, "limited");
    });

    it("does not generate a report for a week without activity", async () => {
      assert.equal(await make(), null);

      assert.equal(
        await WeeklyInsight.countDocuments({
          childId: child._id,
        }),
        0,
      );
    });

    it("does not count activity outside the requested week", async () => {
      await lesson(child, at(-1));
      await lesson(child, at(7));

      assert.equal(await make(), null);
    });

    it("does not generate duplicate reports", async () => {
      await lesson(child, at(0));

      await Promise.all([make(), make(), make()]);

      assert.equal(
        await WeeklyInsight.countDocuments({
          childId: child._id,
          from: FROM,
        }),
        1,
      );
    });

    it("does not generate reports for archived children", async () => {
      await lesson(child, at(0));

      await Child.updateOne({ _id: child._id }, { status: "archived" });

      assert.equal(await make(), null);
    });

    it("excludes attempts marked as poor audio", async () => {
      await recite(child, at(0), {
        teacherDecision: "poor_audio",
      });

      assert.equal(await make(), null);
    });

    it("explains unresolved uncertainty without disclosing findings or drawing a learning conclusion", async () => {
      await recite(child, at(0), {
        result: { decision: "uncertain", findings: [{ code: "private-finding" }] },
        teacherNote: "private-note",
      });
      for (const teacherDecision of ["accepted", "error", "poor_audio"]) {
        await recite(child, at(1), { result: { decision: "uncertain" }, teacherDecision });
      }
      await recite(child, at(7), { result: { decision: "uncertain" } });
      await make();

      const { insight } = (await weekly()).json;
      assert.equal(insight.evidenceStatus, "limited");
      assert.deepEqual(insight.reinforcement, [
        {
          en: "Recitation results requiring clarification: 1",
          ar: "نتائج التلاوة غير المؤكدة: 1",
          detail: {
            en: "These results were uncertain when the report was prepared. No teacher decision had been recorded.",
            ar: "كانت هذه النتائج غير مؤكدة عند إعداد التقرير، ولم يكن قد سُجّل قرار من المعلّم بشأنها.",
          },
        },
      ]);
      assert.doesNotMatch(JSON.stringify(insight), /private-finding|private-note/);
    });

    it("keeps legacy reinforcement titles and returns null without inferring a detail", async () => {
      await lesson(child, at(0));
      const report = await make();
      const title = { en: "Review", ar: "مراجعة" };
      await WeeklyInsight.collection.updateOne(
        { _id: report._id },
        { $set: { reinforcement: [title] } },
      );
      assert.deepEqual((await weekly()).json.insight.reinforcement, [{ ...title, detail: null }]);
    });

    it("returns only active linked competencies in task order and protects the enriched report", async () => {
      const names = [
        { en: "Sharing", ar: "المشاركة" },
        { en: "Cooperation", ar: "التعاون" },
        { en: "Respect", ar: "الاحترام" },
      ];
      const skills = await Competency.create(
        names.map((name, index) => ({
          domain: "character",
          code: randomUUID(),
          name,
          active: index !== 1,
        })),
      );
      const task = await familyTask({
        domain: "character",
        competencies: [skills[2]._id, oid(), skills[1]._id, skills[0]._id],
      });
      await recite(child, at(0), { result: { decision: "uncertain" } });
      await make();

      const [action] = (await weekly()).json.insight.recommendedActions;
      assert.equal(action.contentId, String(task._id));
      assert.equal(action.domain, task.domain);
      assert.equal(action.minutes, task.estimatedMinutes);
      assert.deepEqual(action.competencies, [
        { code: skills[2].code, name: names[2] },
        { code: skills[0].code, name: names[0] },
      ]);
      const denied = await weekly(child._id, "", other.token);
      assert.equal(denied.status, 404);
      assert.equal(denied.json.insight, undefined);

      await Competency.updateOne({ _id: skills[2]._id }, { active: false });
      await Competency.deleteOne({ _id: skills[0]._id });
      assert.deepEqual((await weekly()).json.insight.recommendedActions[0].competencies, []);
    });

    it("respects teacher decisions over uncertain AI results", async () => {
      await recite(child, at(0), {
        result: { decision: "uncertain" },
        teacherDecision: "accepted",
      });

      const report = await make();

      assert.ok(report);
      assert.equal(report.reinforcement.length, 0);
    });

    it("rejects generation for the current week", async () => {
      const currentFrom = addDays(FROM, 7);

      await assert.rejects(() => make(child, { from: currentFrom }), /Only completed weeks/);
    });

    it("recommends a reviewed and published family task", async () => {
      const task = await familyTask();
      await lesson(child, at(0));

      const report = await make();

      assert.equal(report.recommendedActions.length, 1);

      const action = report.recommendedActions[0];

      assert.equal(String(action.contentId), String(task._id));
      assert.ok(action.reasonRule);
      assert.ok(action.rulesVersion);
      assert.ok(action.en);
      assert.ok(action.ar);
    });

    it("does not recommend unapproved or unpublished tasks", async () => {
      await familyTask({
        reviewedBy: null,
        approvedAt: null,
      });

      await familyTask({
        status: "draft",
      });

      await lesson(child, at(0));

      const report = await make();

      assert.equal(report.recommendedActions.length, 0);
    });

    it("does not recommend tasks that exceed the age-band duration limit", async () => {
      await familyTask({
        estimatedMinutes: 60,
      });

      await lesson(child, at(0));

      const report = await make();

      assert.equal(report.recommendedActions.length, 0);
    });

    it("recommends an activity without creating a task assignment", async () => {
      await familyTask();
      await lesson(child, at(0));

      const report = await make();

      assert.equal(report.recommendedActions.length, 1);

      assert.equal(
        await TaskAssignment.countDocuments({
          childId: child._id,
          familyId: child.familyId,
        }),
        0,
      );
    });

    it("produces bilingual report lines", () => {
      const report = buildWeeklyInsight({
        completedActivities: 2,
        activeDays: 2,
        evidenceByDomain: {},
        quran: {
          attempts: 1,
          uncertain: 0,
        },
      });

      for (const line of [...report.progress, ...report.consistency]) {
        assert.ok(line.en);
        assert.match(line.ar, /[\u0600-\u06FF]/);
      }
    });
  });

  describe("weekly subject percentages", () => {
    const createCompetency = (domain, active = true) =>
      Competency.create({
        domain,
        code: randomUUID(),
        name: { en: "Test skill", ar: "مهارة تجريبية" },
        active,
      });

    const addEvidence = (c, competency, offset, result = "met") =>
      EvidenceEvent.collection.insertOne({
        ...ids(c),
        competencyId: competency._id,
        domain: competency.domain,
        sourceType: "activity",
        sourceId: oid(),
        result,
        weight: 1,
        occurredAt: at(offset),
      });

    const subject = (report, domain) => report.subjectPercentages.find((s) => s.domain === domain);

    it("returns four subjects and excludes Quran", async () => {
      await lesson(child, at(0));

      const report = await make();

      assert.deepEqual(
        report.subjectPercentages.map((s) => s.domain),
        ["character", "arabic", "future_skills", "faith"],
      );

      for (const s of report.subjectPercentages) {
        assert.equal(s.percentage, null);
        assert.equal(s.previousPercentage, null);
        assert.equal(s.change, null);
        assert.equal(s.trend, null);
      }
    });

    it("calculates weekly improvement", async () => {
      const competency = await createCompetency("character");

      await addEvidence(child, competency, -1);
      await addEvidence(child, competency, 0);
      await addEvidence(child, competency, 1);

      const report = await make();
      const s = subject(report, "character");

      assert.equal(s.previousPercentage, 40);
      assert.equal(s.percentage, 80);
      assert.equal(s.change, 40);
      assert.equal(s.trend, "improved");
    });

    it("calculates weekly decline", async () => {
      const competency = await createCompetency("arabic");

      for (let i = 1; i <= 5; i++) {
        await addEvidence(child, competency, -i);
      }

      await addEvidence(child, competency, 0, "not_met");

      const report = await make();
      const s = subject(report, "arabic");

      assert.equal(s.previousPercentage, 100);
      assert.equal(s.percentage, 83);
      assert.equal(s.change, -17);
      assert.equal(s.trend, "declined");
    });

    it("returns steady when the percentage does not change", async () => {
      const competency = await createCompetency("faith");

      for (let i = 1; i <= 5; i++) {
        await addEvidence(child, competency, -i);
      }

      await addEvidence(child, competency, 0);

      const report = await make();
      const s = subject(report, "faith");

      assert.equal(s.percentage, 100);
      assert.equal(s.previousPercentage, 100);
      assert.equal(s.change, 0);
      assert.equal(s.trend, "steady");
    });

    it("does not invent a previous percentage for new evidence", async () => {
      const competency = await createCompetency("future_skills");

      await addEvidence(child, competency, 0);

      const report = await make();
      const s = subject(report, "future_skills");

      assert.equal(s.percentage, 40);
      assert.equal(s.previousPercentage, null);
      assert.equal(s.change, null);
      assert.equal(s.trend, null);
    });

    it("excludes evidence after the reporting week", async () => {
      const competency = await createCompetency("character");

      await addEvidence(child, competency, 0);
      await addEvidence(child, competency, 7);
      await addEvidence(child, competency, 8);

      const report = await make();

      assert.equal(subject(report, "character").percentage, 40);
    });

    it("excludes evidence belonging to other children", async () => {
      const competency = await createCompetency("arabic");
      const otherChild = await activeChild(other);
      const sibling = await activeChild(parent);

      await addEvidence(child, competency, 0);
      await addEvidence(otherChild, competency, 0);
      await addEvidence(sibling, competency, 0);

      const report = await make();

      assert.equal(subject(report, "arabic").percentage, 40);
    });

    it("excludes inactive competencies", async () => {
      const competency = await createCompetency("faith", false);

      await addEvidence(child, competency, 0);

      const report = await make();

      assert.equal(subject(report, "faith").percentage, null);
    });

    it("preserves saved percentages and exposes them through the API", async () => {
      const competency = await createCompetency("character");

      await addEvidence(child, competency, 0);

      const report = await make();

      assert.equal(subject(report, "character").percentage, 40);

      await addEvidence(child, competency, 1);
      await addEvidence(child, competency, 2);

      const saved = await make();

      assert.equal(subject(saved, "character").percentage, 40);

      const res = await weekly(child._id, `?from=${FROM}&to=${TO}`);

      assert.equal(res.status, 200);
      assert.equal(subject(res.json.insight, "character").percentage, 40);
    });

    it("returns null percentages for legacy reports", async () => {
      await lesson(child, at(0));

      const report = await make();

      await WeeklyInsight.collection.updateOne(
        { _id: report._id },
        { $unset: { subjectPercentages: "" } },
      );

      const res = await weekly(child._id, `?from=${FROM}&to=${TO}`);

      assert.equal(res.status, 200);
      assert.equal(res.json.insight.subjectPercentages, null);
    });
  });

  describe("weekly summary and family task assignment", () => {
    const addTask = (report, contentId, token = parent.token) =>
      api(`/children/${child._id}/insights/weekly/${report._id}/tasks/${contentId}`, {
        method: "POST",
        token,
      });

    async function setupRecommendation() {
      const task = await familyTask();
      await lesson(child, at(0));
      const report = await make();
      assert.equal(report.recommendedActions.length, 1);
      return { task, report };
    }

    it("returns a personalized bilingual narrative and title", async () => {
      await evidence(child, at(0));
      await evidence(child, at(0));
      await evidence(child, at(1));
      await lesson(child, at(0));
      await make();

      const res = await weekly();

      assert.equal(res.status, 200);
      assert.equal(res.json.insight.summaryTitle.en, "Learning Through Activities");
      assert.ok(res.json.insight.summary.en.includes(child.name));
      assert.match(res.json.insight.summary.en, /completed learning activities/);
      assert.match(res.json.insight.summary.ar, /[\u0600-\u06FF]/);
      assert.match(res.json.insight.summaryTitle.ar, /[\u0600-\u06FF]/);
      assert.doesNotMatch(
        res.json.insight.summary.en,
        /Completed activities:|Active learning days:|Quran attempts:/,
      );
    });

    it("returns a cautious summary for limited evidence", async () => {
      await lesson(child, at(0));
      await make();

      const res = await weekly();

      assert.equal(res.status, 200);
      assert.match(res.json.insight.summary.en, /more evidence is needed/);
      assert.match(res.json.insight.summary.ar, /[\u0600-\u06FF]/);
    });

    it("adds the recommended activity to family tasks", async () => {
      const { task, report } = await setupRecommendation();

      const res = await addTask(report, task._id);

      assert.equal(res.status, 201);
      assert.equal(res.json.duplicate, false);

      const assignment = await TaskAssignment.findById(res.json.assignmentId);

      assert.ok(assignment);
      assert.equal(String(assignment.taskId), String(task._id));
      assert.equal(String(assignment.childId), String(child._id));
      assert.equal(String(assignment.sourceWeeklyInsightId), String(report._id));

      const tasks = await api(`/children/${child._id}/tasks`, {
        token: parent.token,
      });

      assert.equal(tasks.status, 200);
    });

    it("does not create duplicate assignments", async () => {
      const { task, report } = await setupRecommendation();

      const first = await addTask(report, task._id);
      const second = await addTask(report, task._id);

      assert.equal(first.status, 201);
      assert.equal(second.status, 200);
      assert.equal(second.json.duplicate, true);
      assert.equal(first.json.assignmentId, second.json.assignmentId);

      assert.equal(await TaskAssignment.countDocuments({ childId: child._id }), 1);
    });

    it("prevents another family from adding a recommendation", async () => {
      const { task, report } = await setupRecommendation();

      const res = await addTask(report, task._id, other.token);

      assert.equal(res.status, 404);
      assert.equal(await TaskAssignment.countDocuments({}), 0);
    });

    it("rejects content that was not recommended", async () => {
      const { report } = await setupRecommendation();

      const res = await addTask(report, oid());

      assert.equal(res.status, 404);
      assert.equal(await TaskAssignment.countDocuments({}), 0);
    });

    it("rejects a recommendation that is no longer published", async () => {
      const { task, report } = await setupRecommendation();

      await Content.updateOne({ _id: task._id }, { $set: { status: "draft" } });

      const res = await addTask(report, task._id);

      assert.equal(res.status, 409);
      assert.equal(await TaskAssignment.countDocuments({}), 0);
    });

    it("rejects malformed content IDs", async () => {
      const { report } = await setupRecommendation();

      const res = await addTask(report, "invalid-id");

      assert.equal(res.status, 400);
    });
  });

  describe("weekly insight API", () => {
    it("returns all seven days with their activity status", async () => {
      await lesson(child, at(0));
      await lesson(child, at(0));
      await evidence(child, at(2));
      await recite(child, at(6));

      await make();

      const res = await weekly();

      assert.equal(res.status, 200);
      assert.deepEqual(
        res.json.insight.dailyActivity,
        Array.from({ length: 7 }, (_, index) => ({
          date: addDays(FROM, index),
          active: [0, 2, 6].includes(index),
        })),
      );

      assert.equal(res.json.insight.consistency[0].en, "Active learning days: 3 of 7");
    });

    it("excludes poor audio and activity outside the week", async () => {
      await lesson(child, at(1));
      await lesson(child, at(-1));
      await lesson(child, at(7));

      await recite(child, at(3), {
        teacherDecision: "poor_audio",
      });

      await make();

      const res = await weekly();

      assert.equal(res.status, 200);
      assert.deepEqual(
        res.json.insight.dailyActivity.filter((day) => day.active).map((day) => day.date),
        [addDays(FROM, 1)],
      );
    });

    it("returns null daily activity for legacy reports", async () => {
      await lesson(child, at(0));

      const report = await make();

      await WeeklyInsight.collection.updateOne(
        { _id: report._id },
        { $unset: { dailyActivity: "" } },
      );

      const res = await weekly();

      assert.equal(res.status, 200);
      assert.equal(res.json.insight.dailyActivity, null);
    });

    it("uses the report time zone for daily activity", async () => {
      await lesson(child, new Date(`${FROM}T22:30:00Z`));

      await make(child, { timeZone: "Asia/Amman" });

      const res = await weekly();

      assert.equal(res.status, 200);
      assert.equal(res.json.insight.dailyActivity[0].active, false);
      assert.equal(res.json.insight.dailyActivity[1].active, true);
    });

    it("returns the parent's own weekly report", async () => {
      await lesson(child, at(0));
      await make();

      const res = await weekly(child._id, `?from=${FROM}&to=${TO}`);

      assert.equal(res.status, 200);
      assert.equal(res.json.status, "success");
      assert.equal(res.json.insight.from, FROM);
      assert.equal(res.json.insight.to, TO);

      for (const section of ["progress", "consistency", "reinforcement", "recommendedActions"]) {
        assert.ok(Array.isArray(res.json.insight[section]));
      }
    });

    it("returns null when the requested week has no report", async () => {
      const res = await weekly(child._id, `?from=${FROM}&to=${TO}`);

      assert.equal(res.status, 200);
      assert.equal(res.json.insight, null);
    });

    it("returns history with missing weeks", async () => {
      await lesson(child, at(0));
      await make();

      const res = await history(child._id, "?weeks=3");

      assert.equal(res.status, 200);
      assert.equal(res.json.weeks.length, 3);

      assert.deepEqual(res.json.weeks[0], {
        from: FROM,
        to: TO,
        hasReport: true,
        evidenceStatus: "limited",
      });

      assert.equal(res.json.weeks[1].from, addDays(FROM, -7));

      assert.equal(res.json.weeks[1].hasReport, false);
      assert.equal(res.json.weeks[1].evidenceStatus, null);
      assert.equal(res.json.weeks[2].hasReport, false);
    });

    it("does not generate reports when history is opened", async () => {
      await lesson(child, at(0));

      const res = await history();

      assert.equal(res.status, 200);
      assert.equal(res.json.weeks[0].hasReport, false);

      assert.equal(
        await WeeklyInsight.countDocuments({
          childId: child._id,
        }),
        0,
      );
    });

    it("prevents another family from reading reports and history", async () => {
      await lesson(child, at(0));
      await make();

      assert.equal((await weekly(child._id, "", other.token)).status, 404);

      assert.equal((await history(child._id, "", other.token)).status, 404);
    });

    it("requires authentication", async () => {
      const res = await api(`/children/${child._id}/insights/weekly`);

      assert.equal(res.status, 401);
    });

    it("rejects non-parent roles", async () => {
      const admin = await makeStaff("platform_admin");

      assert.equal((await weekly(child._id, "", admin.token)).status, 403);
    });

    it("rejects invalid reporting periods", async () => {
      const current = weekOf(addDays(FROM, 7));

      for (const query of [
        `?from=${FROM}`,
        `?from=${FROM}&to=${FROM}`,
        "?from=yesterday&to=today",
        `?from=${current.from}&to=${current.to}`,
        "?other=1",
      ]) {
        assert.equal((await weekly(child._id, query)).status, 400, query);
      }
    });

    it("rejects invalid history limits", async () => {
      for (const query of ["?weeks=0", "?weeks=53", "?weeks=-1", "?weeks=abc", "?weeks=1.5"]) {
        assert.equal((await history(child._id, query)).status, 400, query);
      }
    });
  });
});
