// The free times the API sends with a teacher (docs/contracts/lessons.md, Times and time zones): each
// once, with its next date after `now`, soonest first. The test teachers are in Amman (UTC+3).

type Hours = { weekday: number; start: string; end: string };

const HALF_HOUR = 30 * 60_000;
const AMMAN = 3 * 60 * 60_000;

/** Every half hour inside the weekly hours, from `now` and for a week. */
export function freeSlotsIn(hours: Hours[], now: Date) {
  const first = Math.floor(now.getTime() / HALF_HOUR) + 1;
  return Array.from(
    { length: 7 * 48 },
    (_, index) => new Date((first + index) * HALF_HOUR),
  ).flatMap((startsAt) => {
    const local = new Date(startsAt.getTime() + AMMAN);
    const weekday = local.getUTCDay();
    const start = local.toISOString().slice(11, 16);
    const free = hours.some(
      (window) => window.weekday === weekday && window.start <= start && start < window.end,
    );
    return free
      ? [
          {
            weekday,
            start,
            date: local.toISOString().slice(0, 10),
            startsAt: startsAt.toISOString(),
          },
        ]
      : [];
  });
}
