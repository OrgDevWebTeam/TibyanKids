// Times in a week, for teacher availability and bookings (BE-08). A time is kept as minutes after
// midnight (0 to 1440) and shown as "HH:MM". All times are in the
// teacher's time zone, the platform's for now (config.familyTimeZone). A family in another time zone
// gets instants to convert (src/utils/familyZone.js).

export const DAY_MINUTES = 24 * 60;

/** "09:30" → 570 ("24:00" is the end of the day, 1440). */
export function toMinute(clock) {
  const [hours, minutes] = clock.split(":").map(Number);
  return hours * 60 + minutes;
}

/** 570 → "09:30" */
export function toClock(minute) {
  const hours = String(Math.floor(minute / 60)).padStart(2, "0");
  return `${hours}:${String(minute % 60).padStart(2, "0")}`;
}

/** True when two windows of the same day share at least one minute. */
export const overlaps = (a, b) => a.weekday === b.weekday && a.start < b.end && b.start < a.end;

/** True when a slot (weekday, start, minutes) fits completely inside one of the windows. */
export const fitsIn = (windows, { weekday, start, minutes }) =>
  windows.some(
    (window) =>
      window.weekday === weekday && window.start <= start && start + minutes <= window.end,
  );

/** A window as the API shows it. */
export const showWindow = ({ weekday, start, end }) => ({
  weekday,
  start: toClock(start),
  end: toClock(end),
});
