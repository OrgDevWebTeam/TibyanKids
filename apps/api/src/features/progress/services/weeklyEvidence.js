import { settings } from "../../../shared/settings/platformSettings.js";
import EvidenceEvent from "../models/EvidenceEvent.js";
import Progress from "../models/Progress.js";
import QuranAttempt from "../../quran/models/QuranAttempt.js";
import { DOMAINS } from "../../../shared/constants.js";
import { addDays, dayOf } from "../../../shared/days.js";
import { planetActivity } from "./planetActivity.js";
import { weekRange } from "../../../shared/weeks.js";

const EVIDENCE_THRESHOLD = {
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
