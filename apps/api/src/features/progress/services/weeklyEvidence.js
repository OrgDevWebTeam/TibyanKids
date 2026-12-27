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

/** How much is known about one planet: a source counts once, and only with a weight. */
function evidenceOf(domain, events, timeZone) {
  const firstBySource = new Map();
  for (const event of events) {
    if (event.domain !== domain || !(event.weight > 0)) continue;
    const key = event.sourceId ? `${event.sourceType}:${event.sourceId}` : String(event._id);
    if (!firstBySource.has(key)) firstBySource.set(key, event);
  }
  const items = [...firstBySource.values()];
  const days = new Set(items.map((item) => dayOf(item.occurredAt, timeZone)));
  return {
    evidenceCount: items.length,
    activeDays: days.size,
    sufficient:
      items.length >= EVIDENCE_THRESHOLD.minItems && days.size >= EVIDENCE_THRESHOLD.minDays,
  };
}

/** What a child did in the week that starts on `from`, for the weekly report. */
export async function collectWeeklyEvidence(child, from, timeZone = settings.timeZone) {
  const range = weekRange(from, timeZone);
  const when = { $gte: range.from, $lt: range.to };
  const scope = { childId: child._id, familyId: child.familyId };

  const [events, activities, allAttempts, onPlanets] = await Promise.all([
    EvidenceEvent.find({ ...scope, occurredAt: when })
      .select("domain result occurredAt sourceType sourceId weight")
      .lean(),
    Progress.find({ ...scope, status: "completed", completedAt: when })
      .select("completedAt")
      .lean(),
    QuranAttempt.find({ ...scope, createdAt: when })
      .select("surah ayah createdAt result.decision teacherDecision")
      .lean(),
    planetActivity(scope, when),
  ]);
  const attempts = allAttempts.filter((attempt) => attempt.teacherDecision !== "poor_audio");
  const uncertain = attempts.filter(
    (attempt) => !attempt.teacherDecision && attempt.result?.decision === "uncertain",
  );

  const moments = [
    ...events.map((event) => event.occurredAt),
    ...activities.map((activity) => activity.completedAt),
    ...attempts.map((attempt) => attempt.createdAt),
    ...onPlanets,
  ];
  const activeDays = new Set(moments.map((at) => dayOf(at, timeZone)));
  const week = Array.from({ length: 7 }, (_, index) => addDays(from, index));

  return {
    completedActivities: activities.length,
    activeDays: activeDays.size,
    dailyActivity: week.map((date) => ({ date, active: activeDays.has(date) })),
    evidenceByDomain: Object.fromEntries(
      DOMAINS.map((domain) => [domain, evidenceOf(domain, events, timeZone)]),
    ),
    quran: { attempts: attempts.length, uncertain: uncertain.length },
  };
}
