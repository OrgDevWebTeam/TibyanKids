import mongoose from "mongoose";
import { assignWeeklyTask } from "../tasks/taskService.js";
import WeeklyInsight from "../Models/WeeklyInsight.js";
import AppError from "../utils/AppError.js";
import { findMyChild } from "../utils/findMyChild.js";
import { invalidInput } from "../middlewares/validate.js";
import {
  weeklyInsightQuerySchema,
  weeklyHistoryQuerySchema,
} from "../validations/summaryValidation.js";
import { weekOf, previousWeek } from "../summaries/weeks.js";
import { addDays } from "../summaries/days.js";

const DEFAULT_HISTORY_WEEKS = 12;

function buildSummary(report) {
  if (report.evidenceStatus === "limited") {
    return {
      en: "Learning activity was recorded this week, but more evidence is needed to assess progress reliably.",
      ar: "تم تسجيل أنشطة تعليمية هذا الأسبوع، ولكن نحتاج إلى مزيد من الأدلة لتقييم التقدم بشكل موثوق.",
    };
  }

  return {
    en: [...report.progress, ...report.consistency].map((item) => item.en).join("; ") + ".",
    ar: [...report.progress, ...report.consistency].map((item) => item.ar).join("، ") + ".",
  };
}

function view(report) {
  return {
    id: report._id,
    from: report.from,
    to: report.to,
    evidenceStatus: report.evidenceStatus,
    summary: buildSummary(report),
    progress: report.progress,
    consistency: report.consistency,
    reinforcement: report.reinforcement,
    recommendedActions: report.recommendedActions,
    message: report.message,
  };
}

export async function getWeeklyInsight(req, res) {
  const child = await findMyChild(req);

  if (!child) {
    throw new AppError(404, "Child not found");
  }

  const query = weeklyInsightQuerySchema.safeParse(req.query);

  if (!query.success) {
    return invalidInput(res, query.error.issues);
  }

  const latest = previousWeek();

  const { from = latest.from, to = latest.to } = query.data;

  const period = weekOf(from);

  if (period.from !== from || period.to !== to) {
    throw new AppError(400, "The period must match one calendar week");
  }

  if (to > latest.to) {
    throw new AppError(400, "Only completed weeks can be requested");
  }

  const report = await WeeklyInsight.findOne({
    childId: child._id,
    familyId: child.familyId,
    from,
    to,
  }).lean();

  res.status(200).json({
    status: "success",
    insight: report ? view(report) : null,
  });
}

export async function listWeeklyInsightHistory(req, res) {
  const child = await findMyChild(req);

  if (!child || child.status !== "active") {
    throw new AppError(404, "Child not found");
  }

  const query = weeklyHistoryQuerySchema.safeParse(req.query);

  if (!query.success) {
    return invalidInput(res, query.error.issues);
  }

  const { weeks = DEFAULT_HISTORY_WEEKS } = query.data;

  const latest = previousWeek();

  const earliest = addDays(latest.from, -(weeks - 1) * 7);

  const reports = await WeeklyInsight.find({
    childId: child._id,
    familyId: child.familyId,
    from: {
      $gte: earliest,
      $lte: latest.from,
    },
  })
    .select("from to evidenceStatus")
    .lean();

  const byWeek = new Map(reports.map((report) => [report.from, report]));

  const history = Array.from({ length: weeks }, (_, index) => {
    const from = addDays(latest.from, -index * 7);
    const report = byWeek.get(from);

    return {
      from,
      to: addDays(from, 6),
      hasReport: Boolean(report),
      evidenceStatus: report?.evidenceStatus ?? null,
    };
  });

  res.status(200).json({
    status: "success",
    weeks: history,
  });
}

export async function addWeeklyRecommendation(req, res) {
  const child = await findMyChild(req);

  if (!child || child.status !== "active") {
    throw new AppError(404, "Child not found");
  }

  const { insightId, contentId } = req.params;

  if (!mongoose.isObjectIdOrHexString(insightId) || !mongoose.isObjectIdOrHexString(contentId)) {
    throw new AppError(400, "Invalid insight or content ID");
  }

  const report = await WeeklyInsight.findOne({
    _id: insightId,
    childId: child._id,
    familyId: child.familyId,
  }).lean();

  if (!report) {
    throw new AppError(404, "Weekly report not found");
  }

  const recommendation = report.recommendedActions.find(
    (action) => String(action.contentId) === contentId.toLowerCase(),
  );

  if (!recommendation) {
    throw new AppError(404, "Recommended activity not found");
  }

  const { assignment, duplicate } = await assignWeeklyTask(child, report, recommendation);

  res.status(duplicate ? 200 : 201).json({
    status: "success",
    assignmentId: assignment._id,
    duplicate,
  });
}
