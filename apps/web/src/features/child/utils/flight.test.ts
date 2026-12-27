import { afterEach, describe, expect, it, vi } from "vitest";
import { flightPath, fly } from "./flight";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("flightPath", () => {
  it("bends through the orbit's middle, as the design's flight does", () => {
    // From the bottom to the right of a middle at (0, 0): the bend goes up and to the left.
    expect(flightPath({ x: 0, y: 100 }, { x: 100, y: 0 }, { x: 0, y: 0 })).toBe(
      "M 0 100 Q 10 10 100 0",
    );
    // The same flight back bends the same way.
    expect(flightPath({ x: 100, y: 0 }, { x: 0, y: 100 }, { x: 0, y: 0 })).toBe(
      "M 100 0 Q 10 10 0 100",
    );
  });
});

describe("fly", () => {
  /** Flies a straight path from (0, 0) to `end`, a frame each 16ms, and gives back each frame. */
  function flight(end: { x: number; y: number }, start = { angle: 0, scale: 1 }) {
    const length = Math.hypot(end.x, end.y);
    const path = {
      getTotalLength: () => length,
      getPointAtLength: (at: number) => ({ x: (end.x * at) / length, y: (end.y * at) / length }),
    } as unknown as SVGPathElement;
    const rocket = { style: { transform: "" } } as HTMLElement;
    let next: FrameRequestCallback | undefined;
    vi.stubGlobal("requestAnimationFrame", (step: FrameRequestCallback) => {
      next = step;
      return 1;
    });
    const land = vi.fn();
    fly(path, rocket, land, start, { angle: 0, scale: 0.5 });
    const read = () => {
      const [x, y, , , angle, scale] = rocket.style.transform.match(/-?[\d.]+(e-?\d+)?/g)!;
      return { x: Number(x), y: Number(y), angle: Number(angle), scale: Number(scale) };
    };
    const frames = [read()];
    for (let now = 0; !land.mock.calls.length; now += 16) {
      next?.(now);
      frames.push(read());
    }
    return frames;
  }

  it("leaves and lands as the rocket stands, with its nose along the path between", () => {
    const frames = flight({ x: 300, y: 0 }, { angle: 28, scale: 1 });
    expect(frames[0]).toEqual({ x: 0, y: 0, angle: 28, scale: 1 });
    expect(frames[Math.floor(frames.length / 2)]!.angle).toBeCloseTo(90);
    expect(frames.at(-1)).toEqual({ x: 300, y: 0, angle: 0, scale: 0.5 });
  });

  it.each([
    ["down and to the left", { x: -300, y: 200 }],
    ["down and to the right", { x: 300, y: 200 }],
    ["up", { x: 10, y: -300 }],
  ])("turns smoothly on a flight %s", (_, end) => {
    const frames = flight(end);
    frames.slice(1).forEach((at, i) => {
      expect(Math.abs(at.angle - frames[i]!.angle)).toBeLessThan(12);
    });
  });
});
