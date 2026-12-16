// Where each child paused each story's video, so leaving the planet and coming back goes on from
// there. In memory only, like the lesson journey: it goes with the tab.
const places = new Map<string, number>();

const key = (childId: string, storyId: string) => `${childId}:${storyId}`;

/** The second to go on from: 0 for a story not started, or finished. */
export function storyPlace(childId: string, storyId: string): number {
  return places.get(key(childId, storyId)) ?? 0;
}

export function keepStoryPlace(childId: string, storyId: string, seconds: number) {
  if (seconds > 0) places.set(key(childId, storyId), seconds);
  else places.delete(key(childId, storyId));
}

/** A time of the video as the design writes it: "1:24". */
export function videoTime(seconds: number): string {
  const whole = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
