// The dates of the Revenue page (docs/contracts/admin-revenue.md): which days a period holds, what it
// is compared with, and how its chart is grouped. Pure: days are YYYY-MM-DD, already in the
// platform's time zone, and every range includes both its ends.
import { addDays } from "../../../shared/days.js";
import { weekOf } from "../../../shared/weeks.js";

export const PERIODS = Object.freeze(["all", "week", "month", "year"]);
// Ten years: 120 points by month
export const MAX_DAYS = 3660;

const DAY_MS = 24 * 60 * 60 * 1000;
/** How many days the range has. */
export const daysIn = ({ from, to }) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
/** The first day of the month. */
const monthStart = (day) => day.slice(0, 7) + "-01";

/** The first day of the month `count` months after this day's month. */
function addMonths(day, count) {
  const date = new Date(monthStart(day) + "T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + count);
  return date.toISOString().slice(0, 10);
}
/** The last day of the month. */
const monthEnd = (day) => addDays(addMonths(day, 1), -1);
/** The earlier of two days. */
const earlier = (a, b) => (a < b ? a : b);

/** The same day of another month, or its last day when that month is shorter. */
const sameDay = (day, months) => {
  const first = addMonths(day, months);
  return earlier(first.slice(0, 8) + day.slice(8), monthEnd(first));
};

/** The days of a period that was chosen by name. `openedOn`: the platform's first day. */
export function periodDays(kind, today, openedOn) {
  if (kind === "week") return { from: weekOf(today).from, to: today };
  if (kind === "month") return { from: monthStart(today), to: today };
  if (kind === "year") return { from: today.slice(0, 4) + "-01-01", to: today };
  return { from: openedOn, to: today };
}

/** The equal time before and how to name it; null for all time. */
export function comparedWith(kind, { from, to }) {
  if (kind === "all") return null;
  if (kind === "week") return { from: addDays(from, -7), to: addDays(to, -7), label: "week" };
  if (kind === "month") return { from: addMonths(from, -1), to: sameDay(to, -1), label: "dates" };
  if (kind === "year") return { from: addMonths(from, -12), to: sameDay(to, -12), label: "dates" };
  if (from === monthStart(from) && to === monthEnd(to)) {
    const months =
      (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
      Number(to.slice(5, 7)) -
      Number(from.slice(5, 7)) +
      1;
    return { from: addMonths(from, -months), to: addDays(from, -1), label: "months" };
  }
  return { from: addDays(from, -daysIn({ from, to })), to: addDays(from, -1), label: "dates" };
}

/** Whether the chart shows days, weeks or months. */
export function groupingOf(kind, range, today) {
  const days = daysIn(range);
  const byLength = days <= 31 ? "day" : days <= 182 ? "week" : "month";
  if (kind === "year") return "month";
  // By month says little until there are two months of it
  if (kind === "all") return sameDay(range.from, 2) <= today ? "month" : byLength;
  return byLength;
}

/** The chart's groups in order, cut to the range; weeks start on the range's first day. */
export function groupsOf(grouping, { from, to }) {
  const groups = [];
  for (let start = from; start <= to;) {
    const end =
      grouping === "day" ? start : grouping === "week" ? addDays(start, 6) : monthEnd(start);
    groups.push({ from: start, to: earlier(end, to) });
    start = addDays(end, 1);
  }
  return groups;
}

/** True when the last week or month goes on after today, so its amount will still grow. */
export function lastIsOpen(grouping, groups, today) {
  const last = groups.at(-1);
  if (!last || grouping === "day" || last.to !== today) return false;
  return grouping === "week" ? daysIn(last) < 7 : last.to !== monthEnd(last.to);
}
