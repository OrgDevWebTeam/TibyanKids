// The dates of a subscription. Pure functions, in UTC: a family that changes its time zone keeps
// the same payment dates.
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The same day some months later. `anchorDay` is the day of the month of the first payment, so a
 * plan that started on the 31st is paid on the last day of a short month, and on the 31st again after.
 */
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

export const addDaysTo = (date, days) => new Date(date.getTime() + days * DAY_MS);

const day = (date) => Math.floor(date.getTime() / DAY_MS);

/** Whole calendar days from one date to another, never below 0. */
export const daysBetween = (from, to) => Math.max(0, day(to) - day(from));
