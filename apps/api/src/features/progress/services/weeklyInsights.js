import Family from "../../accounts/models/Family.js";
import Notification from "../../accounts/models/Notification.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import Child from "../../children/models/Child.js";
import User from "../../accounts/models/User.js";
import WeeklyInsight from "../models/WeeklyInsight.js";
import { weekOf, previousWeek } from "../../../shared/weeks.js";
import { selectWeeklyRecommendation } from "./weeklyRecommendations.js";
import { getWeeklyPercentages } from "./weeklyPercentages.js";
import { collectWeeklyEvidence } from "./weeklyEvidence.js";

/** The report's lines from what the child did. */
export function buildWeeklyInsight(evidence) {
  const sufficient = Object.values(evidence.evidenceByDomain).some((domain) => domain.sufficient);

  const progress = [
    {
      en: `Completed activities: ${evidence.completedActivities}`,
      ar: `الأنشطة المكتملة: ${evidence.completedActivities}`,
    },
    {
      en: `Quran attempts: ${evidence.quran.attempts}`,
      ar: `محاولات التلاوة: ${evidence.quran.attempts}`,
    },
  ];

  const consistency = [
    {
      en: `Active learning days: ${evidence.activeDays} of 7`,
      ar: `أيام التعلم النشط: ${evidence.activeDays} من 7`,
    },
  ];

  const reinforcement = [];

  if (evidence.quran.uncertain > 0) {
    reinforcement.push({
      en: `Recitation results requiring clarification: ${evidence.quran.uncertain}`,
      ar: `نتائج التلاوة غير المؤكدة: ${evidence.quran.uncertain}`,
      detail: {
        en: "These results were uncertain when the report was prepared. No teacher decision had been recorded.",
        ar: "كانت هذه النتائج غير مؤكدة عند إعداد التقرير، ولم يكن قد سُجّل قرار من المعلّم بشأنها.",
      },
    });
  }

  return {
    evidenceStatus: sufficient ? "sufficient" : "limited",
    dailyActivity: evidence.dailyActivity,
    progress,
    consistency,
    reinforcement,
    recommendedActions: [],
    message: sufficient
      ? null
      : {
          en: "Limited evidence. No reliable learning conclusions can be drawn for this week.",
          ar: "الأدلة محدودة. لا يمكن استخلاص نتائج تعليمية موثوقة لهذا الأسبوع.",
        },
  };
}

/** Whether the child's account is still open. */
function isActive(childId, familyId, session = null) {
  return Child.exists({ _id: childId, familyId, status: "active" }).session(session);
}

/** Tells the parent about a new report, unless they turned these notices off (on when not saved). */
async function tellParent(insight, parentId, session) {
  const parent = await User.findById(parentId)
    .select("preferences.notifications.weeklyReport")
    .session(session)
    .lean();
  if (parent?.preferences?.notifications?.weeklyReport === false) return;
  const { familyId, childId, from, to } = insight;
  const notice = {
    userId: parentId,
    familyId,
    childId,
    type: "weekly_insight",
    title: {
      en: `Weekly report available: ${from} - ${to}`,
      ar: `التقرير الأسبوعي متاح: ${from} - ${to}`,
    },
    weeklyInsightId: insight._id,
  };
  await Notification.create([notice], { session });
}

/** Saves the report and its notice together; null when the child's account closed meanwhile. */
function saveInsight(report, parentId) {
  return inTransaction(async (session) => {
    if (!(await isActive(report.childId, report.familyId, session))) return null;
    const [created] = await WeeklyInsight.create([report], { session });
    await tellParent(created, parentId, session);
    return created;
  });
}

/** Makes a child's weekly report once; null when there is nothing to say. */
export async function generateWeeklyInsight(
  childId,
  { now = new Date(), timeZone = settings.timeZone, from = previousWeek(now, timeZone).from } = {},
) {
  const period = weekOf(from);

  if (period.from !== from) {
    throw new Error("Invalid week start date");
  }

  if (period.to > previousWeek(now, timeZone).to) {
    throw new Error("Only completed weeks can be generated");
  }

  const child = await Child.findOne({
    _id: childId,
    status: "active",
  }).select("familyId status dateOfBirth quranLevel arabicLevel");

  if (!child) return null;

  const scope = {
    childId: child._id,
    familyId: child.familyId,
    from: period.from,
  };

  const existing = await WeeklyInsight.findOne(scope).lean();

  if (existing) return existing;

  const evidence = await collectWeeklyEvidence(child, period.from, timeZone);

  if (evidence.activeDays === 0) {
    return null;
  }

  if (!(await isActive(child._id, child.familyId))) return null;

  const report = buildWeeklyInsight(evidence);

  report.subjectPercentages = await getWeeklyPercentages(child, period.from, timeZone);

  report.recommendedActions = await selectWeeklyRecommendation(child, {
    now,
  });

  const family = await Family.findById(child.familyId).select("parentId").lean();
  if (!family?.parentId) return null;

  try {
    return await saveInsight({ ...scope, to: period.to, timeZone, ...report }, family.parentId);
  } catch (error) {
    // Made by another run at the same moment
    if (error.code === 11000) return WeeklyInsight.findOne(scope).lean();
    throw error;
  }
}

/** Makes last week's report for every active child. */
async function makeWeeklyInsights({ now = new Date(), timeZone = settings.timeZone } = {}) {
  const period = previousWeek(now, timeZone);

  const children = await Child.find({
    status: "active",
  })
    .select("_id")
    .lean();

  for (const child of children) {
    try {
      await generateWeeklyInsight(child._id, {
        from: period.from,
        timeZone,
        now,
      });
    } catch (error) {
      console.error(`Weekly insight failed for child ${child._id}: ${error.message}`);
    }
  }
}

/** One run of the job; an error is only logged. */
async function runWeeklyInsightsSafely() {
  try {
    await makeWeeklyInsights();
  } catch (error) {
    console.error(`Weekly insights failed: ${error.message}`);
  }
}

/** Runs the job every hour. */
export function startWeeklyInsights() {
  void runWeeklyInsightsSafely();

  setInterval(runWeeklyInsightsSafely, 60 * 60 * 1000).unref();
}
