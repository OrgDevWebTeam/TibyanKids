import WeeklyInsight from "../models/WeeklyInsight.js";
import AppError from "../../../shared/AppError.js";
import { findMyChild } from "../../../shared/security/findMyChild.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import {
  weeklyInsightQuerySchema,
  weeklyHistoryQuerySchema,
} from "../validation/summaryValidation.js";
import { weekOf, previousWeek } from "../../../shared/weeks.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { addDays, dayOf } from "../../../shared/days.js";
import { weekOverview } from "../services/weekOverview.js";
import { contentDetails, getLearningTime } from "../services/learningTime.js";

const DEFAULT_HISTORY_WEEKS = 12;

function buildSummary(report, child) {
  const name = child.name || "";
  const subjectEn = name || "Your child";
  const subjectAr = name || "طفلك";

  const readCount = (items, prefix) => {
    const line = items.find((item) => item.en.startsWith(prefix));
    return Number(line?.en.match(/\d+/)?.[0] ?? 0);
  };

  const activities = readCount(report.progress, "Completed activities:");
  const attempts = readCount(report.progress, "Quran attempts:");
  const days = readCount(report.consistency, "Active learning days:");

  if (report.evidenceStatus === "limited") {
    return {
      title: {
        en: "Small Steps in Learning",
        ar: "خطوات صغيرة نحو التعلم",
      },
      summary: {
        en: `${subjectEn} engaged in learning this week, but more evidence is needed to understand learning progress reliably.`,
        ar: `شهد هذا الأسبوع مشاركة ${subjectAr} في التعلم، ونحتاج إلى مزيد من الأدلة لتقييم التقدم بشكل موثوق.`,
      },
    };
  }

  if (days >= 5) {
    return {
      title: {
        en: "A Week of Consistent Learning",
        ar: "أسبوع من الاستمرارية في التعلم",
      },
      summary: {
        en: `${subjectEn} maintained a regular learning routine across most of the week, building a foundation for continued learning.`,
        ar: `أظهر سجل تعلم ${subjectAr} انتظامًا في المشاركة خلال معظم أيام الأسبوع، مما يدعم استمرارية التعلم.`,
      },
    };
  }

  if (activities > 0 && attempts > 0) {
    return {
      title: {
        en: "A Week of Varied Learning",
        ar: "أسبوع من التعلم المتنوع",
      },
      summary: {
        en: `${subjectEn} explored different learning experiences this week through completed activities and Quran recitation practice.`,
        ar: `تنوعت تجربة تعلم ${subjectAr} هذا الأسبوع بين إكمال الأنشطة التعليمية وممارسة تلاوة القرآن.`,
      },
    };
  }

  if (attempts > 0) {
    return {
      title: {
        en: "A Week of Quran Practice",
        ar: "أسبوع من ممارسة التلاوة",
      },
      summary: {
        en: `${subjectEn} engaged in Quran recitation practice this week, with opportunities to continue developing recitation skills.`,
        ar: `شهد هذا الأسبوع مشاركة ${subjectAr} في ممارسة تلاوة القرآن، مع فرص لمواصلة تطوير مهارات التلاوة.`,
      },
    };
  }

  if (activities > 0) {
    return {
      title: {
        en: "Learning Through Activities",
        ar: "التعلم من خلال الأنشطة",
      },
      summary: {
        en: `${subjectEn} completed learning activities this week, providing a foundation for further practice and exploration.`,
        ar: `شهد هذا الأسبوع إكمال ${subjectAr} للأنشطة التعليمية، مما يوفر أساسًا لمواصلة التعلم والممارسة.`,
      },
    };
  }

  return {
    title: {
      en: "A Week of Learning Engagement",
      ar: "أسبوع من المشاركة في التعلم",
    },
    summary: {
      en: `${subjectEn} engaged in recorded learning experiences this week, with opportunities to build a more regular learning routine.`,
      ar: `شهد هذا الأسبوع مشاركة ${subjectAr} في تجارب تعليمية، مع فرص لتعزيز انتظام التعلم.`,
    },
  };
}

function view(report, child) {
  const { title, summary } = buildSummary(report, child);
  return {
    id: report._id,
    from: report.from,
    to: report.to,
    evidenceStatus: report.evidenceStatus,
    subjectPercentages: report.subjectPercentages ?? null,
    summaryTitle: title,
    summary,
    progress: report.progress,
    consistency: report.consistency,
    dailyActivity: report.dailyActivity ?? null,
    reinforcement: report.reinforcement.map(({ en, ar, detail }) => ({
      en,
      ar,
      detail: detail ? { en: detail.en, ar: detail.ar } : null,
    })),
    recommendedActions: report.recommendedActions,
    message: report.message,
  };
}

/**
 * What is worked out when the report is opened, so reports from before it have it too: the learning
 * time, and the length and subject of each recommended activity.
 */
async function withTimes(report, child) {
  const [learningTime, details] = await Promise.all([
    getLearningTime(report),
    contentDetails(
      report.recommendedActions.map((action) => action.contentId),
      { includeCompetencies: true },
    ),
  ]);
  return {
    ...view(report, child),
    learningTime,
    recommendedActions: report.recommendedActions.map((action) => {
      const content = details.get(String(action.contentId));
      return {
        ...action,
        minutes: content?.estimatedMinutes ?? null,
        domain: content?.domain ?? null,
        competencies: (content?.competencies ?? []).map(({ code, name }) => ({
          code,
          name: { en: name.en, ar: name.ar },
        })),
      };
    }),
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
    insight: report ? await withTimes(report, child) : null,
  });
}

/**
 * GET /children/:id/insights/weekly/overview: what happened in a week, this one when no week is given.
 * Unlike the report, it has the week that is not over yet.
 */
export async function getWeekOverview(req, res) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");

  const query = weeklyInsightQuerySchema.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);

  const thisWeek = weekOf(dayOf(new Date(), settings.timeZone));
  const { from = thisWeek.from, to = thisWeek.to } = query.data;
  const period = weekOf(from);
  if (period.from !== from || period.to !== to) {
    throw new AppError(400, "The period must match one calendar week");
  }
  if (from > thisWeek.from) throw new AppError(400, "The week has not started yet");

  res.status(200).json({ status: "success", week: await weekOverview(child, from) });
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
    // The week that is not over: it has an overview, and no report yet
    current: weekOf(addDays(latest.to, 1)),
    weeks: history,
  });
}
