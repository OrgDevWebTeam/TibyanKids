// The story the child opened. It stays in memory, so no id is in the address.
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
