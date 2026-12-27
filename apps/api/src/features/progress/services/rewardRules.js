// The rules of the rewards (FR-GAM-001, FR-GAM-002): XP, level and streak. Pure values and functions
// with no database. The CRS gives no numbers, so these are the project's chosen starting rules.
import { addDays } from "../../../shared/days.js";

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
    // Every task given on a day finished: it lights the day of the streak, and gives no XP of its own
    // (Osama, 23/12; from 17/12 until then the first thing finished lit it)
    task_done: 0,
    practice: 0, // older days only: trying counted for the streak before 17/12
  }),

  // The most XP of one day. It is applied when the XP is read, so lowering it or the level size
  // would take XP or levels from children: only ever raise the limit.
  DAILY_XP: 100,

  LATE_FAMILY_TASK_XP: 7,
});

// What lights a day of the streak: all of its tasks done (src/features/tasks/services/taskDays.js)
export const STREAK_SOURCE = "task_done";

export const REWARD_SOURCES = Object.freeze(Object.keys(REWARD_RULES.POINTS));

const limited = (points) => Math.min(points, REWARD_RULES.DAILY_XP);

/** The XP of all days together, each day within the day's limit. */
export function totalXp(days) {
  return [...days.values()].reduce((sum, points) => sum + limited(points), 0);
}

/**
 * Lit days in a row, with no missed day between them: a day with no tasks is passed over. Today only
 * counts once its tasks are done, and never breaks it. `days` and `missed` are Sets of YYYY-MM-DD.
 */
export function streakFor(days, today, missed = new Set()) {
  let longest = 0;
  let run = 0;
  for (const day of [...new Set([...days.keys(), ...missed])].sort()) {
    if (days.has(day)) run += 1;
    else if (day < today) run = 0;
    longest = Math.max(longest, run);
  }
  return { current: run, longest, activeToday: days.has(today) };
}

/**
 * Everything the rewards screen shows. `days` is a Map: YYYY-MM-DD to the points earned that day;
 * `taskDays` a Set of the days lit, `missed` of those with a task not done; `level` the child's level
 * (childLevel).
 */
export function rewardsView(days, today, { taskDays, missed, level }) {
  const total = totalXp(days);
  const xpOn = (day) => limited(days.get(day) ?? 0);
  const dayView = (date) => ({ date, active: taskDays.has(date), xp: xpOn(date) });
  return {
    xp: { total, today: xpOn(today), dailyLimit: REWARD_RULES.DAILY_XP },
    level,
    streak: streakFor(taskDays, today, missed),
    calendarWeek: Array.from({ length: 7 }, (_, index) =>
      dayView(addDays(today, index - ((new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7))),
    ),
    week: [-6, -5, -4, -3, -2, -1, 0].map((offset) => dayView(addDays(today, offset))),
  };
}
