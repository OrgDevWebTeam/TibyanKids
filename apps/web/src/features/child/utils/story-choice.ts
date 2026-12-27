// The story the child opened. Like the chosen child on the dashboard, it stays in memory, so the
// address carries the language only (no ids in URLs). The way in (the Space home's planets,
// Figma "Child World · 6–8" sections 3 and 4) calls `openStory` before going to the lesson.
let chosen: string | undefined;

/** Remembers the story the child chose. */
export function openStory(storyId: string) {
  chosen = storyId;
}

/** The planet itself was opened: it chooses its story. */
export function openStoryPlanet() {
  chosen = undefined;
}

/** The story to show on the lesson page, if one was opened in this tab. */
export function chosenStory(): string | undefined {
  return chosen;
}
