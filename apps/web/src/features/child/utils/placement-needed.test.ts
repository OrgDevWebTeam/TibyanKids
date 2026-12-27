import { describe, expect, it } from "vitest";
import { type TrackPlacement } from "@/shared/api/placement-api";
import { skipPlacement, tracksToPlace } from "./placement-needed";

const NEW: TrackPlacement[] = [
  { track: "arabic", status: "in_progress", id: "p1" },
  { track: "quran", status: "not_started" },
];

describe("tracksToPlace", () => {
  it("keeps the tracks whose test is not done, in order", () => {
    expect(tracksToPlace("child-a", NEW)).toEqual(["arabic", "quran"]);
    expect(
      tracksToPlace("child-a", [{ track: "arabic", status: "completed", id: "p1" }, NEW[1]!]),
    ).toEqual(["quran"]);
  });

  it("leaves out a track that needs no test, for that child only", () => {
    skipPlacement("child-b", "quran");
    expect(tracksToPlace("child-b", NEW)).toEqual(["arabic"]);
    expect(tracksToPlace("child-c", NEW)).toEqual(["arabic", "quran"]);
  });
});
