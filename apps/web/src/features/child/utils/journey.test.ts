import { describe, expect, it } from "vitest";
import {
  MAPS,
  cubicBezier,
  fitMap,
  loopLength,
  mainLine,
  orbitOf,
  parkPoint,
  planetPoint,
  standardEasing,
  tripEasing,
  tripMs,
  tripPath,
} from "./journey";

const desktop = MAPS.desktop;

describe("the journey map", () => {
  it("puts the planets in the desktop frame's zigzag", () => {
    expect([0, 1, 2, 3, 4].map((index) => planetPoint(desktop, index))).toEqual([
      { x: 210, y: 389.2 },
      { x: 520, y: 589.2 },
      { x: 830, y: 389.2 },
      { x: 1140, y: 589.2 },
      { x: 1450, y: 389.2 },
    ]);
  });

  it("draws each orbit line round its planet, 1.4 times the frame's 248 × 257.28, and parks on its bottom point", () => {
    const orbit = orbitOf(desktop, 0);
    expect(orbit.cx).toBe(210);
    expect(orbit.rx).toBeCloseTo(124 * 1.4, 6);
    expect(orbit.ry).toBeCloseTo(128.64 * 1.4, 6);
    expect(orbit.cy).toBeCloseTo(404.32, 6);
    // The rocket: on Arabic and on Faith.
    expect(parkPoint(desktop, 0).x).toBe(210);
    expect(parkPoint(desktop, 0).y).toBeCloseTo(584.416, 6);
    expect(parkPoint(desktop, 3).x).toBe(1140);
    expect(parkPoint(desktop, 3).y).toBeCloseTo(784.416, 6);
  });

  it("keeps the larger orbits clear of one another on every screen", () => {
    for (const [size, map] of Object.entries(MAPS)) {
      const [a, b] = [orbitOf(map, 0), orbitOf(map, 1)];
      expect(Math.hypot(b.cx - a.cx, b.cy - a.cy), size).toBeGreaterThan(a.ry + b.ry);
    }
  });

  it("draws the main line through the bottom points, level at each", () => {
    expect(mainLine(desktop)).toBe(
      "M 210 584.42 C 365 584.42 365 784.42 520 784.42 C 675 784.42 675 584.42 830 584.42" +
        " C 985 584.42 985 784.42 1140 784.42 C 1295 784.42 1295 584.42 1450 584.42",
    );
  });

  it("scales the tablet frame from the desktop one", () => {
    expect(planetPoint(MAPS.tablet, 1)).toEqual({ x: 416, y: 471.36 });
    expect(parkPoint(MAPS.tablet, 0).y).toBeCloseTo(584.416 * 0.8, 6);
  });

  it("draws a shorter screen smaller", () => {
    expect(fitMap(desktop, 1)).toBe(desktop);
    const small = fitMap(desktop, 0.75);
    expect(small.width).toBe(1245);
    expect(planetPoint(small, 1).x).toBeCloseTo(390, 6);
    expect(planetPoint(small, 1).y).toBeCloseTo(441.9, 6);
    expect(small.stroke).toBe(desktop.stroke);
  });
});

describe("a trip", () => {
  it("goes on the main line, then once round the new planet the way it came", () => {
    // Arabic → Quran: to the right, so up the right side (anticlockwise, sweep 0).
    expect(tripPath(desktop, 0, 1)).toBe(
      "M 210 584.42 C 365 584.42 365 784.42 520 784.42" +
        " A 173.6 180.1 0 0 0 520 424.22 A 173.6 180.1 0 0 0 520 784.42",
    );
    // Faith → Manners: to the left, so up the left side (sweep 1).
    expect(tripPath(desktop, 3, 2)).toBe(
      "M 1140 784.42 C 985 784.42 985 584.42 830 584.42" +
        " A 173.6 180.1 0 0 1 830 224.22 A 173.6 180.1 0 0 1 830 584.42",
    );
  });

  it("passes every planet on the way", () => {
    const path = tripPath(desktop, 4, 0);
    expect(path.match(/C /g)).toHaveLength(4);
    expect(path.endsWith("A 173.6 180.1 0 0 1 210 584.42")).toBe(true);
  });

  it("takes as long as the prototype's trips", () => {
    expect(tripMs(0, 1)).toBe(3740);
    expect(tripMs(0, 2)).toBe(4640);
    expect(tripMs(3, 0)).toBe(5540);
    expect(tripMs(4, 0)).toBe(6440);
  });
});

describe("the rocket's way along a trip", () => {
  it("is where the 9b timelines have it", () => {
    // [share of the time, share of the way], read off Arabic → Quran and Arabic → Faith.
    const read = [
      [0.146, 0.042],
      [0.292, 0.2],
      [0.474, 0.432],
      [0.619, 0.611],
      [0.802, 0.828],
      [0.947, 0.96],
      [0.308, 0.26],
      [0.521, 0.498],
      [0.734, 0.75],
      [0.947, 0.964],
    ] as const;
    for (const [time, way] of read) expect(Math.abs(tripEasing(time) - way)).toBeLessThan(0.04);
  });

  it("ends with once round the orbit", () => {
    expect(loopLength(desktop, 1)).toBeCloseTo(793.7 * 1.4, 0);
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
