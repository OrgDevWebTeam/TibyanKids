import { describe, expect, it } from "vitest";
import { orbitScale } from "./orbit-size";

describe("the planets' scale on the 9–11 orbit", () => {
  it("is larger than the design's frames, whose planets were too small", () => {
    // 1 in the Desktop frame and 0.8333 in the Tablet one
    expect(orbitScale("desktop", 1440, 1024)).toBe(1.4);
    expect(orbitScale("desktop", 1920, 950)).toBe(1.4);
    expect(orbitScale("desktop", 1366, 650)).toBeGreaterThan(1.05);
    expect(orbitScale("tablet", 1024, 768)).toBe(1.2);
    expect(orbitScale("tablet", 768, 1024)).toBeGreaterThan(1.05);
  });

  it("is a tenth smaller than the Phone frame's, where the planets would touch", () => {
    expect(orbitScale("phone", 844, 390)).toBe(0.6);
    expect(orbitScale("phone", 932, 440)).toBe(0.6667);
  });

  it("shrinks on low screens, more and more", () => {
    const heights = [800, 720, 640, 600, 560, 520];
    const scales = heights.map((height) => orbitScale("desktop", 1280, height));
    expect(scales[0]).toBeLessThan(1.4);
    expect(scales).toEqual([...scales].sort((a, b) => b - a));
    expect(new Set(scales).size).toBe(heights.length);
  });

  it("keeps the planets on an upright phone's screen, and always shows them", () => {
    expect(orbitScale("phone", 390, 844)).toBeCloseTo(0.557, 3);
    expect(orbitScale("phone", 568, 200)).toBe(0.3);
  });
});
