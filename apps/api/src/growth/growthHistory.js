import EvidenceEvent from "../Models/EvidenceEvent.js";
import { DOMAINS } from "../constants/index.js";
import config from "../config/env.js";
import { addDays, dayOf, startOfDay } from "../summaries/days.js";
import { deriveCompetencyState, summarizeDomain } from "./growthRules.js";

export const HISTORY_WEEKS = 8;

export async function getGrowthHistory(child, competencies, now = new Date()) {
  const timeZone = config.familyTimeZone;
  const today = dayOf(now, timeZone);

  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();

  const daysSinceWeekStart = (weekday - config.weekStartsOn + 7) % 7;

  const currentWeekStart = addDays(today, -daysSinceWeekStart);

  const events = await EvidenceEvent.find({
    childId: child._id,
    familyId: child.familyId,
    competencyId: {
      $in: competencies.map((c) => c._id),
    },
    occurredAt: {
      $lt: startOfDay(currentWeekStart, timeZone),
    },
  })
    .sort({ occurredAt: 1, _id: 1 })
    .select("competencyId weight result occurredAt")
    .lean();

  const history = [];

  for (let week = HISTORY_WEEKS; week >= 1; week -= 1) {
    const from = addDays(currentWeekStart, -week * 7);
    const to = addDays(from, 6);
    const cutoff = startOfDay(addDays(to, 1), timeZone);

    const evidenceByCompetency = new Map();

    for (const event of events) {
      if (event.occurredAt >= cutoff) break;

      const key = String(event.competencyId);

      if (!evidenceByCompetency.has(key)) {
        evidenceByCompetency.set(key, []);
      }

      evidenceByCompetency.get(key).push(event);
    }

    const domains = DOMAINS.map((domain) => {
      const inDomain = competencies.filter((c) => c.domain === domain);

      const states = inDomain.map((competency) =>
        deriveCompetencyState(evidenceByCompetency.get(String(competency._id)) ?? []),
      );

      return {
        domain,
        ...summarizeDomain(inDomain, states),
      };
    });

    history.push({ from, to, domains });
  }

  return history;
}
