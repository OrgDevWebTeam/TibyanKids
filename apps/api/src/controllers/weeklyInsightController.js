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

function view(report) {
  return {
    id: report._id,
    from: report.from,
    to: report.to,
    evidenceStatus: report.evidenceStatus,
    subjectPercentages: report.subjectPercentages ?? null,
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
