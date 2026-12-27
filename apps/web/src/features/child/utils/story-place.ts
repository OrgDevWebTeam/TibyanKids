import { keepPlace, keptPlace } from "@/shared/utils/kept-lessons";

// Where each child paused each video, kept on this device, so leaving the planet and coming back,
// also another day, goes on from there. Only the planet's minutes start anew each day.
const STORAGE_NAME = "tibyan.video.v1";

/** The name a story's place is kept under. */
const key = (childId: string, storyId: string) => `${childId}:${storyId}`;

/** The second to go on from: 0 for a story not started, or finished. */
export function storyPlace(childId: string, storyId: string): number {
  const seconds = keptPlace(STORAGE_NAME, key(childId, storyId))?.seconds;
  return typeof seconds === "number" && seconds > 0 ? seconds : 0;
}

/** Keeps the second the child stopped at. */
export function keepStoryPlace(childId: string, storyId: string, seconds: number) {
  keepPlace(
    STORAGE_NAME,
    key(childId, storyId),
    seconds > 0 ? { step: 0, xp: 0, seconds } : undefined,
  );
}

/** A time of the video as the design writes it: "1:24". */
export function videoTime(seconds: number): string {
  const whole = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
