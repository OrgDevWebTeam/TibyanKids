import { describe, expect, it } from "vitest";
import { EDGES, FRAME, LINE, SPOTS, cardPlace, edgeLine } from "./planet-map";

describe("edgeLine", () => {
  it("draws Story → Quran where the desktop frame has it", () => {
    const line = edgeLine(SPOTS.desktop.story, SPOTS.desktop.quran, LINE.desktop.gap);
    // "Line · Story → Quran": left 308.8, top 188.13, 310.11 × 28.7, in a layer 96px down.
    expect(line.x1).toBeCloseTo(308.8, 0);
    expect(line.y1).toBeCloseTo(312.83, 0);
    expect(line.x2).toBeCloseTo(618.91, 0);
    expect(line.y2).toBeCloseTo(284.13, 0);
  });

  it("joins the five planets in one ring of lines", () => {
    const ends = EDGES.flat();
    for (const planet of new Set(ends)) {
      expect(ends.filter((end) => end === planet)).toHaveLength(2);
    }
  });
});

describe("cardPlace", () => {
  const card = { width: 254, height: 150 };

  it("opens after the ring, and on its left in Arabic", () => {
    const spot = SPOTS.desktop.arabic;
    expect(cardPlace(spot, card, "desktop", false).left).toBeCloseTo(461.2 + 83.2 + 16);
    expect(cardPlace(spot, card, "desktop", true).left).toBeCloseTo(461.2 - 83.2 - 16 - 254);
  });

  it("goes to the other side when there is no room, and stays under the nav bar", () => {
    const place = cardPlace(SPOTS.desktop.manners, card, "desktop", false);
    expect(place.left + card.width).toBeLessThanOrEqual(FRAME.desktop.width - 16);
    expect(place.left).toBeCloseTo(1224.2 - 83.2 - 16 - 254);
    expect(cardPlace(SPOTS.phone.quran, card, "phone", false).top).toBe(72);
  });
});

describe("SPOTS", () => {
  it("keeps the rings clear of the nav bar", () => {
    const navBottom = { desktop: 88, tablet: 76, phone: 64 };
    for (const size of ["desktop", "tablet", "phone"] as const) {
      for (const spot of Object.values(SPOTS[size])) {
        expect(spot.y - spot.ring / 2).toBeGreaterThan(navBottom[size]);
      }
    }
  });
});
