// The lessons under way, kept on this device. Storage can be missing or full: then a lesson starts at step one.

/** Where a child stopped: the step (from 0), the XP it gave so far and what the planet adds. */
export type KeptPlace = { step: number; xp: number; [key: string]: unknown };

/** The lessons kept on this device. */
function readLessons(name: string): Record<string, unknown> {
  try {
    const value = JSON.parse(localStorage.getItem(name) ?? "{}") as unknown;
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** Whether it is a whole number from zero up. */
const isCount = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 0;

/** Where the child stopped, if it was kept. */
export function keptPlace(name: string, childId: string): KeptPlace | undefined {
  const value = readLessons(name)[childId];
  if (typeof value !== "object" || value === null) return undefined;
  const { step, xp, ...rest } = value as Record<string, unknown>;
  return isCount(step) && isCount(xp) ? { ...rest, step, xp } : undefined;
}

/** Keeps the lesson under way, or forgets it once it is finished. */
export function keepPlace(name: string, childId: string, place: KeptPlace | undefined): void {
  const lessons = readLessons(name);
  if (place) lessons[childId] = place;
  else delete lessons[childId];
  try {
    localStorage.setItem(name, JSON.stringify(lessons));
  } catch {
    // Not kept: the lesson starts from its first step next time.
  }
}
