// When "Today's learning complete!" shows (Figma "Child World · 6–8", section "15· Daily learning
// complete · celebration"). Pure parts and the little kept on this device, so they are easy to test.

/** What is read of the day's plan (GET /today): the API says what was finished today. */
type PlanPart = { done?: boolean };

/**
 * Whether the whole plan of today is finished: its ayat and its lessons. The real-life missions of
 * the family do not count (Osama, 17/12). An empty plan, or an item the API does not answer for, is
 * not a finished day.
 */
export function isLearningDone(rows: readonly PlanPart[]): boolean {
  return rows.length > 0 && rows.every((row) => row.done === true);
}

/** Where the last celebrated day is kept: child id to day. */
export const LEARNING_DAY_STORAGE_NAME = "tibyan.learning-day.v1";

// Storage can be missing or full (private windows, blocked site data): every access is guarded.
function readDays(): Record<string, unknown> {
  const value = JSON.parse(localStorage.getItem(LEARNING_DAY_STORAGE_NAME) ?? "{}") as unknown;
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * Whether the child comes back to the Space home with the day's plan finished, not celebrated yet
 * on this device. Without storage it never shows: it would stand before the home every time.
 */
export function shouldShowLearningDone(
  childId: string,
  day: string,
  rows: readonly PlanPart[],
): boolean {
  if (!isLearningDone(rows)) return false;
  try {
    const days = readDays();
    localStorage.setItem(LEARNING_DAY_STORAGE_NAME, JSON.stringify(days));
    return days[childId] !== day;
  } catch {
    return false;
  }
}

/** Keeps the day as celebrated, so the home opens as usual until the next one. */
export function keepLearningShown(childId: string, day: string): void {
  try {
    const days = { ...readDays(), [childId]: day };
    localStorage.setItem(LEARNING_DAY_STORAGE_NAME, JSON.stringify(days));
  } catch {
    // Not kept: shouldShowLearningDone says no without storage.
  }
}

/** "number counts 1,240 → 1,290 · HOLD steps": the ten steps, in equal parts of today's XP. */
export const COUNT_STEPS_MS = [700, 850, 970, 1090, 1200, 1320, 1430, 1550, 1660, 1780] as const;

/** The XP shown after `step` of the ten steps: from the total before today to the total now. */
export function countAt(total: number, today: number, step: number): number {
  return total - today + Math.round((today * step) / COUNT_STEPS_MS.length);
}
