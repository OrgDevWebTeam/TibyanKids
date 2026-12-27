import EvidenceEvent from "../models/EvidenceEvent.js";
import { DOMAINS } from "../../../shared/constants.js";
import config from "../../../shared/settings/env.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { addDays, dayOf, startOfDay } from "../../../shared/days.js";
import { averageMinutes } from "./planetMinutes.js";
import { deriveCompetencyState, summarizeWithPractice } from "./growthRules.js";

// The finest first. A period with too few points is drawn in finer steps, so a child who joined
// this week has a line and not a single dot.
const STEPS = ["day", "week", "month"];
const PERIOD_STEP = { week: "week", month: "month", year: "month" };
const MIN_POINTS = 3;
const YEAR_MONTHS = 12;

/** The first day of the month. */
function monthStart(date) {
  return `${date.slice(0, 7)}-01`;
}

/** The first day of the month, some months later. */
function addMonths(date, months) {
  const value = new Date(`${monthStart(date)}T00:00:00Z`);
  value.setUTCMonth(value.getUTCMonth() + months);
  return value.toISOString().slice(0, 10);
}

/** The first day of the week. */
function weekStart(date) {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -((weekday - config.weekStartsOn + 7) % 7));
}

/** Where the point after the one that holds `date` starts. */
function nextStart(date, step, calendarWeeks) {
  if (step === "day") return addDays(date, 1);
  if (step === "month") return addMonths(date, 1);
  return addDays(calendarWeeks ? weekStart(date) : date, 7);
}

/** The days, weeks or months between two dates. */
function split(from, to, step, calendarWeeks) {
  const points = [];
  for (let cursor = from; cursor <= to;) {
    const next = nextStart(cursor, step, calendarWeeks);
    const end = addDays(next, -1);
    points.push({ from: cursor, to: end < to ? end : to });
    cursor = next;
  }
  return points;
}

/** The points of the history, oldest first, and their step; at most 12 months. */
export function getPeriods(createdOn, today, { period = "week", from, to } = {}) {
  const picked = Boolean(from && to);
  let start = picked ? from : createdOn;
  const end = picked ? to : today;
  if (!picked && period === "year") {
    const yearAgo = addMonths(today, 1 - YEAR_MONTHS);
    if (yearAgo > start) start = yearAgo;
  }

  let index = STEPS.indexOf(PERIOD_STEP[period]);
  let points = split(start, end, STEPS[index], !picked);
  while (points.length < MIN_POINTS && index > 0) {
    index -= 1;
    points = split(start, end, STEPS[index], !picked);
  }
  return { step: STEPS[index], points };
}

/** How each planet's percentage changed over time. */
export async function getGrowthHistory(
  child,
  competencies,
  practice,
  minutes,
  now = new Date(),
  options = {},
) {
  const timeZone = settings.timeZone;
  const today = dayOf(now, timeZone);
  const createdOn = dayOf(child.createdAt, timeZone);
  const { step, points: periods } = getPeriods(createdOn, today, options);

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
        // A day still to come has no time
        minutes: averageMinutes(minutes, domain, from, to < today ? to : today),
        ...summarizeWithPractice(
          inDomain,
          states,
          practice.filter((item) => item.domain === domain && item.occurredAt < cutoff),
        ),
      };
    });

    history.push({ from, to, domains });
  }

  return { createdOn, step, history };
}
