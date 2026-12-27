import { type PlacementTrack, type TrackPlacement } from "@/shared/api/placement-api";

// Tracks that need no test (409 or 404). Only starting one says so, so it is remembered here, in memory.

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
