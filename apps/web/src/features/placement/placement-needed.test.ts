import { describe, expect, it } from "vitest";
import { type TrackPlacement } from "./placement-api";
import { skipPlacement, tracksToPlace } from "./placement-needed";

const NEW: TrackPlacement[] = [
  { track: "quran", status: "not_started" },
  { track: "arabic", status: "in_progress", id: "p2" },
];

describe("tracksToPlace", () => {
  it("keeps the tracks whose test is not done, in order", () => {
    expect(tracksToPlace("child-a", NEW)).toEqual(["quran", "arabic"]);
    expect(
      tracksToPlace("child-a", [
        { track: "quran", status: "completed", id: "p1", score: 50, level: 2 },
        NEW[1]!,
      ]),
    ).toEqual(["arabic"]);
  });

  it("leaves out a track that needs no test, for that child only", () => {
    skipPlacement("child-b", "quran");
    expect(tracksToPlace("child-b", NEW)).toEqual(["arabic"]);
    expect(tracksToPlace("child-c", NEW)).toEqual(["quran", "arabic"]);
  });
});
