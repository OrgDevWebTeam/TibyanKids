import { type PlacementTrack } from "./placement-api";

// Each subject's placement test comes the first time the child opens that subject, not before
// the child's day (Mohammad, 11/12): the Quran test before the first Quran session, the Arabic
// test before the first Arabic lesson. Like the chosen surah, the choice stays in memory, so the
// address carries the language only. Without one (a reload), the placement page opens the day.

export type PlacementChoice = {
  track: PlacementTrack;
  /** Where the child goes once the track is placed, without the language: "quran". */
  then: string;
};

let chosen: PlacementChoice | undefined;

export function placeBefore(track: PlacementTrack, then: string) {
  chosen = { track, then };
}

export function chosenPlacement(): PlacementChoice | undefined {
  return chosen;
}

export function clearPlacement() {
  chosen = undefined;
}
