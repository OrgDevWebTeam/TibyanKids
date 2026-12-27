import { keepPlace, keptPlace } from "@/shared/utils/kept-lessons";
import { type FaithLesson, type FaithQuestion } from "@/features/child/api/faith-api";

// Where a child stopped in a Faith or Character lesson, kept on this device ("Welcome back").

/** Where the lessons under way are kept: child id to lesson. */
export const FAITH_STORAGE_NAME = "tibyan.faith.v1";
export const CHARACTER_STORAGE_NAME = "tibyan.character.v1";

/** Something to open: questions, a video, or both. */
export const hasSomething = (lesson: FaithLesson | null): lesson is FaithLesson =>
  lesson !== null && (lesson.questions.length > 0 || Boolean(lesson.video));

/** The questions as the child meets them: those in the video by their second, then the rest. */
export function askedInOrder(lesson: FaithLesson): FaithQuestion[] {
  if (!lesson.video) return lesson.questions;
  return [...lesson.questions].sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity) || 0);
}

/**
 * The place to open a lesson on: the kept one, or the first question not answered yet when the child
 * went further on another device.
 */
export function faithPlace(
  childId: string,
  lesson: FaithLesson,
  storage = FAITH_STORAGE_NAME,
): { step: number; xp: number } {
  const kept = keptPlace(storage, childId);
  // The content may have changed since: a step that is gone starts the lesson again.
  const place =
    kept?.lesson === lesson.id && kept.step < lesson.questions.length
      ? { step: kept.step, xp: kept.xp }
      : { step: 0, xp: 0 };
  const next = askedInOrder(lesson).findIndex((question) => !question.answered);
  return next > place.step ? { step: next, xp: place.xp } : place;
}

/** Keeps the lesson under way, or forgets it once it is finished. */
export function keepFaithPlace(
  childId: string,
  lesson: FaithLesson,
  place: { step: number; xp: number } | undefined,
  storage = FAITH_STORAGE_NAME,
): void {
  keepPlace(storage, childId, place && { lesson: lesson.id, ...place });
}
