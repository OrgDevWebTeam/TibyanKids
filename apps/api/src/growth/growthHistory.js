import EvidenceEvent from "../Models/EvidenceEvent.js";
import { DOMAINS } from "../constants/index.js";
import config from "../config/env.js";
import { settings } from "../config/platformSettings.js";
import { addDays, dayOf, startOfDay } from "../summaries/days.js";
import { deriveCompetencyState, summarizeDomain } from "./growthRules.js";

export const HISTORY_WEEKS = 8;

const HISTORY_MONTHS = 6;
const HISTORY_YEAR_MONTHS = 12;

function monthStart(date) {
  return `${date.slice(0, 7)}-01`;
}

function addMonths(date, months) {
  const value = new Date(`${monthStart(date)}T00:00:00Z`);
  value.setUTCMonth(value.getUTCMonth() + months);
  return value.toISOString().slice(0, 10);
}

function getPeriods(today, { period = "week", from, to } = {}) {
  const periods = [];

  // Custom date range.
  if (from && to) {
    let cursor = from;

    while (cursor <= to) {
      const next = period === "week" ? addDays(cursor, 7) : addMonths(cursor, 1);

      const end = addDays(next, -1);

      periods.push({
        from: cursor,
        to: end < to ? end : to,
      });

      cursor = next;
    }

    return periods;
  }

  // Default weekly history.
  if (period === "week") {
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();

    const daysSinceWeekStart = (weekday - config.weekStartsOn + 7) % 7;

    const currentWeekStart = addDays(today, -daysSinceWeekStart);

    for (let week = HISTORY_WEEKS; week >= 1; week -= 1) {
      const start = addDays(currentWeekStart, -week * 7);

      periods.push({
        from: start,
        to: addDays(start, 6),
      });
    }

    return periods;
  }

  // Month: six monthly points.
  // Year: twelve monthly points.
  const count = period === "month" ? HISTORY_MONTHS : HISTORY_YEAR_MONTHS;

  const currentMonthStart = monthStart(today);

  for (let month = count; month >= 1; month -= 1) {
    const start = addMonths(currentMonthStart, -month);

    periods.push({
      from: start,
      to: addDays(addMonths(start, 1), -1),
    });
  }

  return periods;
}

export async function getGrowthHistory(child, competencies, now = new Date(), options = {}) {
  const timeZone = settings.timeZone;
  const today = dayOf(now, timeZone);
  const periods = getPeriods(today, options);

  if (periods.length === 0) return [];

  const lastPeriod = periods[periods.length - 1];

  const events = await EvidenceEvent.find({
    childId: child._id,
    familyId: child.familyId,
    competencyId: {
      $in: competencies.map((c) => c._id),
    },
    occurredAt: {
      $lt: startOfDay(addDays(lastPeriod.to, 1), timeZone),
      $lte: now,
    },
  })
    .sort({ occurredAt: 1, _id: 1 })
    .select("competencyId weight result occurredAt")
    .lean();

  const history = [];

  for (const { from, to } of periods) {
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
