// The dates of a subscription. Pure functions, in UTC: a family that changes its time zone keeps
// the same payment dates.
const DAY_MS = 24 * 60 * 60 * 1000;

/** The same day some months later; `anchorDay` keeps the 31st after a short month. */
export function addMonths(date, months, anchorDay = date.getUTCDate()) {
  const first = new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth() + months,
      1,
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
    ),
  );
  const lastDay = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  first.setUTCDate(Math.min(anchorDay, lastDay));
  return first;
}

/** The same time, some days later. */
export const addDaysTo = (date, days) => new Date(date.getTime() + days * DAY_MS);

/** The number of the day, to count days between dates. */
const day = (date) => Math.floor(date.getTime() / DAY_MS);

/** Whole calendar days from one date to another, never below 0. */
export const daysBetween = (from, to) => Math.max(0, day(to) - day(from));
