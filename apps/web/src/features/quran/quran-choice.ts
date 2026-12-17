// The surah the child chose on "Today's missions", or "continue" (Continue after a session: the
// API picks the surah). Like the story of the lesson journey, it stays in memory, so the address
// carries the language only (no ids in URLs). Without one (a reload), the Quran page resumes the
// session that is running, if any.
let chosen: number | "continue" | undefined;

export function openQuran(surah: number | "continue") {
  chosen = surah;
}

export function chosenSurah(): number | "continue" | undefined {
  return chosen;
}
