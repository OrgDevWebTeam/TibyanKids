// The rules of the rewards (FR-GAM-001, FR-GAM-002): XP, level and streak. Pure values and functions
// with no database. The CRS gives no numbers, so these are the project's chosen starting rules.
import { addDays } from "../summaries/days.js";

export const REWARD_RULES = Object.freeze({
  // Rewards are for learning and effort only: there is no source for buying, inviting or logging in
  POINTS: Object.freeze({
    quran_session: 20,
    quran_ayah: 10, // an ayah the checker found right, the first time
    activity: 15, // a story or a lesson
    family_task: 15,
    placement: 10,
    faith_question: 5,
    character_question: 5,
    arabic_item: 5,
    practice: 0, // trying counts for the streak, not for XP
  }),

  // The most XP of one day. It is applied when the XP is read, so lowering it or the level size
  // would take XP or levels from children: only ever raise the limit.
  DAILY_XP: 100,

  LATE_FAMILY_TASK_XP: 7,

  XP_PER_LEVEL: 100,
});

export const REWARD_SOURCES = Object.freeze(Object.keys(REWARD_RULES.POINTS));

const limited = (points) => Math.min(points, REWARD_RULES.DAILY_XP);

/** The XP of all days together, and the level it gives. */
export function levelFor(days) {
  const { XP_PER_LEVEL } = REWARD_RULES;
  const total = [...days.values()].reduce((sum, points) => sum + limited(points), 0);
  return {
    total,
    number: 1 + Math.floor(total / XP_PER_LEVEL),
    xp: total % XP_PER_LEVEL,
    xpNeeded: XP_PER_LEVEL,
  };
}

/** Days in a row with something done. Today only counts once something is done, and never breaks it. */
export function streakFor(days, today) {
  let longest = 0;
  let run = 0;
  let previous = null;
  for (const day of [...days.keys()].sort()) {
    run = previous && addDays(previous, 1) === day ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = day;
  }
  const alive = previous === today || previous === addDays(today, -1);
  return { current: alive ? run : 0, longest, activeToday: days.has(today) };
}

/** Everything the rewards screen shows. `days` is a Map: YYYY-MM-DD to the points earned that day. */
export function rewardsView(days, today) {
  const { total, ...level } = levelFor(days);
  const xpOn = (day) => limited(days.get(day) ?? 0);
  return {
    xp: { total, today: xpOn(today), dailyLimit: REWARD_RULES.DAILY_XP },
    level,
    streak: streakFor(days, today),
    calendarWeek: Array.from({ length: 7 }, (_, index) => {
      const date = addDays(today, index - ((new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7));
      return { date, active: days.has(date), xp: xpOn(date) };
    }),
    week: [-6, -5, -4, -3, -2, -1, 0].map((offset) => {
      const date = addDays(today, offset);
      return { date, active: days.has(date), xp: xpOn(date) };
    }),
  };
}
