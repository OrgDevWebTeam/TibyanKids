import { describe, expect, it } from "vitest";
import { flightPath } from "./flight";

describe("flightPath", () => {
  it("bows away from the orbit's centre", () => {
    // From the bottom to the right of a centre at (0, 0): the bend goes down and to the right.
    expect(flightPath({ x: 0, y: 100 }, { x: 100, y: 0 }, { x: 0, y: 0 })).toBe(
      "M 0 100 Q 83.3 83.3 100 0",
    );
    // The same flight back bows the same way.
    expect(flightPath({ x: 100, y: 0 }, { x: 0, y: 100 }, { x: 0, y: 0 })).toBe(
      "M 100 0 Q 83.3 83.3 0 100",
    );
  });
});
