// The surah chosen on "Today's missions". In memory, so no id is in the address; a reload resumes the open one.
let chosen: number | undefined;

/** Remembers the surah the child chose. */
export function openQuran(surah: number) {
  chosen = surah;
}

/** The surah the child chose. */
export function chosenSurah(): number | undefined {
  return chosen;
}
