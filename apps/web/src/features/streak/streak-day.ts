// When the streak celebration shows (Figma "Child World · 6–8", section "10· Streak celebration"),
// and the days of its "This week" card. Pure parts and the little kept on this device, so they are
// easy to test. The API counts the streak; a missed day is never pointed at (rewards.md, decision 2).

/** The parts of the API's rewards used here; its week is the last 7 days, the last one today. */
export type StreakDay = { date: string; active: boolean };
export type Streak = { streak: number; activeToday: boolean; week: readonly StreakDay[] };

/** Every seventh day of a streak has the gold flame: 7, 14, 21... */
export function isMilestone(streak: number): boolean {
  return streak > 0 && streak % 7 === 0;
}

/** A day of the card: a flame, the dotted ring of the day to come next, or an empty dot. */
export type WeekDay = { date: string; state: "done" | "next" | "empty" };

const DAY_MS = 24 * 60 * 60 * 1000;

/** The instant of a calendar day ("2026-12-16"), at midnight UTC. */
export function dayDate(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

/**
 * Monday to Sunday of the week that has today, from the API's last 7 days (the last one is today).
 * Once today is done, tomorrow is the dotted day; before that, today is.
 */
export function weekOf(days: readonly StreakDay[]): WeekDay[] {
  const today = days.at(-1);
  if (!today) return [];
  const done = new Set(days.filter((day) => day.active).map((day) => day.date));
  const at = dayDate(today.date);
  const sinceMonday = (at.getUTCDay() + 6) % 7;
  const next = sinceMonday + (today.active ? 1 : 0);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(at.getTime() + (index - sinceMonday) * DAY_MS).toISOString().slice(0, 10);
    if (done.has(date)) return { date, state: "done" };
    return { date, state: index === next ? "next" : "empty" };
  });
}

/** Where the last celebrated day is kept: child id to day. */
export const STREAK_STORAGE_KEY = "tibyan.streak.v1";

// Storage can be missing or full (private windows, blocked site data): every access is guarded.
function readDays(): Record<string, unknown> {
  const value = JSON.parse(localStorage.getItem(STREAK_STORAGE_KEY) ?? "{}") as unknown;
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * Whether the child comes back to the Space home with the first activity of the day, not celebrated
 * yet on this device. Without storage it never shows: it would stand before the home every time.
 */
export function shouldCelebrate(childId: string, rewards: Streak | undefined): boolean {
  const today = rewards?.week.at(-1);
  if (!rewards || !today || !rewards.activeToday || rewards.streak < 1) return false;
  try {
    const days = readDays();
    localStorage.setItem(STREAK_STORAGE_KEY, JSON.stringify(days));
    return days[childId] !== today.date;
  } catch {
    return false;
  }
}

/** Keeps the day as celebrated, so the home opens as usual until the next one. */
export function keepCelebrated(childId: string, day: string): void {
  try {
    localStorage.setItem(STREAK_STORAGE_KEY, JSON.stringify({ ...readDays(), [childId]: day }));
  } catch {
    // Not kept: shouldCelebrate says no without storage.
  }
}
