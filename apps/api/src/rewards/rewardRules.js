// The rules of the rewards (FR-GAM-001, FR-GAM-002): XP, level and streak. Pure values and functions
// with no database. The CRS gives no numbers, so these are the project's chosen starting rules.
import { PER_DAY, TRIES } from "../arabic/arabicDay.js";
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
    // The first task of a day finished (a lesson, a story, an ayah, a surah, the Arabic day or a
    // family task): it lights the day of the streak, and gives no XP of its own (Osama, 17/12)
    task_done: 0,
    practice: 0, // older days only: trying counted for the streak before 17/12
  }),

  // The most XP of one day. It is applied when the XP is read, so lowering it or the level size
  // would take XP or levels from children: only ever raise the limit.
  DAILY_XP: 100,

  LATE_FAMILY_TASK_XP: 7,
});

// What lights a day of the streak: a task finished, never a try or a test. The first three are
// older days, saved before task_done.
export const STREAK_SOURCES = Object.freeze([
  "task_done",
  "quran_session",
  "activity",
  "family_task",
]);

export const REWARD_SOURCES = Object.freeze(Object.keys(REWARD_RULES.POINTS));

const limited = (points) => Math.min(points, REWARD_RULES.DAILY_XP);

/** The XP of all days together, each day within the day's limit. */
export function totalXp(days) {
  return [...days.values()].reduce((sum, points) => sum + limited(points), 0);
}

/**
 * Days in a row with a task done. Today only counts once a task is done, and never breaks it.
 * `days` is a Set (or a Map) of YYYY-MM-DD.
 */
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

/**
 * Everything the rewards screen shows. `days` is a Map: YYYY-MM-DD to the points earned that day;
 * `taskDays` a Set of the days with a task done; `level` the child's level (childLevel).
 */
export function rewardsView(days, today, { taskDays, level }) {
  const total = totalXp(days);
  const xpOn = (day) => limited(days.get(day) ?? 0);
  const dayView = (date) => ({ date, active: taskDays.has(date), xp: xpOn(date) });
  return {
    xp: { total, today: xpOn(today), dailyLimit: REWARD_RULES.DAILY_XP },
    level,
    streak: streakFor(taskDays, today),
    calendarWeek: Array.from({ length: 7 }, (_, index) =>
      dayView(addDays(today, index - ((new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7))),
    ),
    week: [-6, -5, -4, -3, -2, -1, 0].map((offset) => dayView(addDays(today, offset))),
  };
}

/**
 * When an Arabic day was done: as many items finished in a day as the stage's shortest planned day
 * brings (`needed`, by stage; PER_DAY without a plan).
 */
export function arabicDaysDone(items, needed = PER_DAY) {
  const byDay = new Map();
  for (const { _id, accepted, tries, at } of items) {
    if (!needed[_id.stage] || !(accepted || tries >= TRIES)) continue;
    const key = _id.day + ":" + _id.stage;
    byDay.set(key, [...(byDay.get(key) ?? []), at]);
  }
  return [...byDay].flatMap(([key, times]) => {
    const count = needed[key.split(":")[1]];
    return times.length >= count ? [times.sort((a, b) => a - b)[count - 1]] : [];
  });
}
