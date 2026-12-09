import { describe, expect, it } from "vitest";
import { cubicBezier, flightPath, standardEasing } from "./flight";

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

describe("easing", () => {
  it("starts at 0, ends at 1 and follows the curve", () => {
    expect(standardEasing(0)).toBe(0);
    expect(standardEasing(1)).toBe(1);
    expect(standardEasing(0.5)).toBeCloseTo(0.774, 2);
    expect(cubicBezier(0, 0, 1, 1)(0.3)).toBeCloseTo(0.3, 3);
  });
});
