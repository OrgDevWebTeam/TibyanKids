// How the minutes of the weekly report are added up (docs/contracts/weekly-report.md). Pure functions:
// learningTime.js reads the database.
import { addDays, dayOf } from "../../../shared/days.js";

const MINUTE_MS = 60 * 1000;

export const TIME_RULES = Object.freeze({
  // Steps at most this far apart are one sitting
  GAP_MINUTES: 5,
  // A step is saved when it is finished, so a sitting began a little before its first one
  FIRST_STEP_MINUTES: 1,
  // A placement test that was left open is not hours of learning
  MAX_PLACEMENT_MINUTES: 15,
});

/** The minutes of the sittings these steps make. `steps`: instants, in any order. */
export function sittingMinutes(steps) {
  const times = steps.map(Number).sort((a, b) => a - b);
  let total = 0;
  times.forEach((time, index) => {
    const gap = index === 0 ? Infinity : (time - times[index - 1]) / MINUTE_MS;
    total += gap <= TIME_RULES.GAP_MINUTES ? gap : TIME_RULES.FIRST_STEP_MINUTES;
  });
  return total;
}

/**
 * The week's answer. `steps`: instants of recitations and Arabic steps. `activities`: { at, minutes }
 * of what has a length of its own. `from` is the first day of the week.
 */
export function learningTimeView({ from, timeZone, steps, activities }) {
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(from, index);
    const onDay = (instant) => dayOf(instant, timeZone) === date;
    const minutes =
      sittingMinutes(steps.filter(onDay)) +
      activities.filter(({ at }) => onDay(at)).reduce((sum, item) => sum + item.minutes, 0);
    return { date, minutes: Math.round(minutes) };
  });
  const totalMinutes = days.reduce((sum, day) => sum + day.minutes, 0);
  const learningDays = days.filter((day) => day.minutes > 0).length;
  return {
    totalMinutes,
    learningDays,
    averageMinutes: learningDays > 0 ? Math.round(totalMinutes / learningDays) : 0,
    days,
  };
}
