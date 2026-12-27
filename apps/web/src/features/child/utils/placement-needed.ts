import { type PlacementTrack, type TrackPlacement } from "@/shared/api/placement-api";

// The placement tests come first, before the child chooses a pet and sees the planets (Osama,
// 16/12). A track can still read "not started" when it needs no test: the teacher confirmed the
// Quran level (409), or there is no test for the child's age (404). Only starting it says so, so it
// is remembered here, in memory, and the child goes on instead of coming back to the test.

const skipped = new Map<string, Set<PlacementTrack>>();

/** Starting this track's test said that the child needs none. */
export function skipPlacement(childId: string, track: PlacementTrack) {
  skipped.set(childId, new Set(skipped.get(childId)).add(track));
}

/** The tracks the child still has to take a test in, in the API's order. */
export function tracksToPlace(childId: string, tracks: TrackPlacement[]): PlacementTrack[] {
  return tracks
    .filter(({ track, status }) => status !== "completed" && !skipped.get(childId)?.has(track))
    .map(({ track }) => track);
}
