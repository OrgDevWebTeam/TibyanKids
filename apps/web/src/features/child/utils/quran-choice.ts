// The surah the child chose on "Today's missions" (the API's lesson of the day decides what is
// recited). Like the story of the lesson journey, it stays in memory, so the address carries the
// language only (no ids in URLs). Without one (a reload), the Quran page resumes the session that
// is running, if any.
let chosen: number | undefined;

/** Remembers the surah the child chose. */
export function openQuran(surah: number) {
  chosen = surah;
}

/** The surah the child chose. */
export function chosenSurah(): number | undefined {
  return chosen;
}
