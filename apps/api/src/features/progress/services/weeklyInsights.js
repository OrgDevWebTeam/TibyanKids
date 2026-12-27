import Family from "../../accounts/models/Family.js";
import Notification from "../../accounts/models/Notification.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import Child from "../../children/models/Child.js";
import EvidenceEvent from "../models/EvidenceEvent.js";
import Progress from "../models/Progress.js";
import QuranAttempt from "../../quran/models/QuranAttempt.js";
import User from "../../accounts/models/User.js";
import WeeklyInsight from "../models/WeeklyInsight.js";
import { DOMAINS } from "../../../shared/constants.js";
import { addDays, dayOf } from "../../../shared/days.js";
import { planetActivity } from "./planetActivity.js";
import { weekOf, weekRange, previousWeek } from "../../../shared/weeks.js";
import { selectWeeklyRecommendation } from "./weeklyRecommendations.js";
import { getWeeklyPercentages } from "./weeklyPercentages.js";

export const EVIDENCE_THRESHOLD = {
  minItems: 3,
  minDays: 2,
};

export async function collectWeeklyEvidence(child, from, timeZone = settings.timeZone) {
  const range = weekRange(from, timeZone);

  const when = {
    $gte: range.from,
    $lt: range.to,
  };

  const scope = {
    childId: child._id,
    familyId: child.familyId,
  };

  const [events, activities, attempts, onPlanets] = await Promise.all([
    EvidenceEvent.find({
      ...scope,
      occurredAt: when,
    })
      .select("domain result occurredAt sourceType sourceId weight")
      .lean(),

    Progress.find({
      ...scope,
      status: "completed",
      completedAt: when,
    })
      .select("completedAt")
      .lean(),

    QuranAttempt.find({
      ...scope,
      createdAt: when,
    })
      .select("surah ayah createdAt result.decision teacherDecision")
      .lean(),

    planetActivity(scope, when),
  ]);

  const validAttempts = attempts.filter((attempt) => attempt.teacherDecision !== "poor_audio");

  const activeDays = new Set([
    ...events.map((event) => dayOf(event.occurredAt, timeZone)),
    ...activities.map((activity) => dayOf(activity.completedAt, timeZone)),
    ...validAttempts.map((attempt) => dayOf(attempt.createdAt, timeZone)),
    ...onPlanets.map((at) => dayOf(at, timeZone)),
  ]);

  const dailyActivity = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(from, index);

    return {
      date,
      active: activeDays.has(date),
    };
  });

  const evidenceByDomain = Object.fromEntries(
    DOMAINS.map((domain) => {
      const items = events.filter((event) => event.domain === domain && event.weight > 0);

      const sources = new Map();

      for (const item of items) {
        const key = item.sourceId ? `${item.sourceType}:${item.sourceId}` : String(item._id);

        if (!sources.has(key)) {
          sources.set(key, item);
        }
      }

      const distinctItems = [...sources.values()];

      const days = new Set(distinctItems.map((item) => dayOf(item.occurredAt, timeZone)));

      return [
        domain,
        {
          evidenceCount: distinctItems.length,
          activeDays: days.size,
          sufficient:
            distinctItems.length >= EVIDENCE_THRESHOLD.minItems &&
            days.size >= EVIDENCE_THRESHOLD.minDays,
        },
      ];
    }),
  );

  return {
    completedActivities: activities.length,
    activeDays: activeDays.size,
    dailyActivity,
    evidenceByDomain,
    quran: {
      attempts: validAttempts.length,
      uncertain: validAttempts.filter(
        (attempt) => !attempt.teacherDecision && attempt.result?.decision === "uncertain",
      ).length,
    },
  };
}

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

  const stillActive = await Child.exists({
    _id: child._id,
    familyId: child.familyId,
    status: "active",
  });

  if (!stillActive) return null;

  const report = buildWeeklyInsight(evidence);

  report.subjectPercentages = await getWeeklyPercentages(child, period.from, timeZone);

  report.recommendedActions = await selectWeeklyRecommendation(child, {
    now,
  });

  const family = await Family.findById(child.familyId).select("parentId").lean();

  if (!family?.parentId) return null;

  let savedReport;

  try {
    await inTransaction(async (session) => {
      const active = await Child.exists({
        _id: child._id,
        familyId: child.familyId,
        status: "active",
      }).session(session);

      if (!active) return;

      const [created] = await WeeklyInsight.create(
        [
          {
            ...scope,
            to: period.to,
            timeZone,
            ...report,
          },
        ],
        { session },
      );

      savedReport = created;

      // The report is always saved. The parent can turn off only the notice about it (settings);
      // an account from before the switches has none saved, which means on.
      const parent = await User.findById(family.parentId)
        .select("preferences.notifications.weeklyReport")
        .session(session)
        .lean();
      if (parent?.preferences?.notifications?.weeklyReport === false) return;

      await Notification.create(
        [
          {
            userId: family.parentId,
            familyId: child.familyId,
            childId: child._id,
            type: "weekly_insight",
            title: {
              en: `Weekly report available: ${period.from} - ${period.to}`,
              ar: `التقرير الأسبوعي متاح: ${period.from} - ${period.to}`,
            },
            weeklyInsightId: created._id,
          },
        ],
        { session },
      );
    });

    return savedReport ?? null;
  } catch (error) {
    if (error.code === 11000) {
      return WeeklyInsight.findOne(scope).lean();
    }

    throw error;
  }
}

export async function makeWeeklyInsights({ now = new Date(), timeZone = settings.timeZone } = {}) {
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

async function runWeeklyInsightsSafely() {
  try {
    await makeWeeklyInsights();
  } catch (error) {
    console.error(`Weekly insights failed: ${error.message}`);
  }
}

export function startWeeklyInsights() {
  void runWeeklyInsightsSafely();

  setInterval(runWeeklyInsightsSafely, 60 * 60 * 1000).unref();
}
