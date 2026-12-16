import { keepPlace, keptPlace } from "@/lib/kept-lessons";
import { type FaithLesson } from "./faith-api";

// Where a child stopped in a Faith lesson, kept on this device ("Welcome back").

/** Where the lessons under way are kept: child id to lesson. */
export const FAITH_STORAGE_NAME = "tibyan.faith.v1";

/** The place to open a lesson on: the kept one, or its first step when it is another lesson. */
export function faithPlace(childId: string, lesson: FaithLesson): { step: number; xp: number } {
  const kept = keptPlace(FAITH_STORAGE_NAME, childId);
  // The content may have changed since: a step that is gone starts the lesson again.
  return kept?.lesson === lesson.id && kept.step < lesson.questions.length
    ? { step: kept.step, xp: kept.xp }
    : { step: 0, xp: 0 };
}

/** Keeps the lesson under way, or forgets it once it is finished. */
export function keepFaithPlace(
  childId: string,
  lesson: FaithLesson,
  place: { step: number; xp: number } | undefined,
): void {
  keepPlace(FAITH_STORAGE_NAME, childId, place && { lesson: lesson.id, ...place });
}
