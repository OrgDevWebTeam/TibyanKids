import { describe, expect, it } from "vitest";
import { HOME_PLANETS } from "./home-world";
import {
  EDGES,
  LINE,
  type MapLayout,
  RING_UNITS,
  type Size,
  cardPlace,
  edgeLine,
  mapFlight,
  mapLayout,
  parkSpot,
} from "./planet-map";

/** The size orbit-size.ts gives a window. */
function sizeOf(width: number, height: number): Size {
  if (height < 501 || width < 768) return "phone";
  return width < 1280 ? "tablet" : "desktop";
}

const layout = (width: number, height: number) => mapLayout(sizeOf(width, height), width, height);

/** Phones, tablets, laptops' browsers and large screens, lying and upright. */
const SCREENS = [568, 667, 740, 844, 932, 768, 820, 1024, 1194, 1280, 1366, 1440, 1536, 1920, 2560]
  .flatMap((width) =>
    [320, 375, 390, 430, 560, 600, 650, 730, 768, 834, 950, 1024, 1180, 1300].map(
      (height) => [width, height] as const,
    ),
  )
  .map(([width, height]) => [`${width}×${height}`, layout(width, height)] as const);

/** Every point of a flight's path. */
function way(d: string) {
  const [x0, y0, cx, cy, x1, y1] = d.match(/-?[\d.]+/g)!.map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  return Array.from({ length: 51 }, (_, step) => {
    const t = step / 50;
    const at = (a: number, b: number, c: number) =>
      (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t ** 2 * c;
    return { x: at(x0, cx, x1), y: at(y0, cy, y1) };
  });
}

/** A planet with its percentage above it and its name under it. */
function box(map: MapLayout, planet: (typeof HOME_PLANETS)[number]) {
  const { x, y, ring } = map.spots[planet];
  const percent = map.size === "phone" ? 10 : 19.2;
  return {
    left: x - ring / 2,
    right: x + ring / 2,
    top: y - (92.3 / RING_UNITS) * ring - percent,
    bottom: y + (126 / RING_UNITS) * ring,
  };
}

describe("mapLayout", () => {
  it("draws larger planets than the design's frames, over the whole screen", () => {
    // The rings were 166px in the Desktop frame, 120px in the Tablet one and 73px in the Phone one,
    // and smaller still on a laptop, whose browser is lower than the frame
    expect(layout(1440, 1024).spots.story.ring).toBeCloseTo(249, 0);
    expect(layout(1024, 768).spots.story.ring).toBeGreaterThan(170);
    expect(layout(844, 390).spots.story.ring).toBeGreaterThan(90);
    expect(layout(1366, 650).spots.story.ring).toBeGreaterThan(165);
    for (const [screen, { spots, width }] of SCREENS) {
      expect(spots.story.x - spots.story.ring / 2, screen).toBeLessThan(85);
      expect(spots.manners.x, screen).toBeCloseTo(width - spots.story.x);
    }
  });

  it("keeps the planets between the bars, clear of one another", () => {
    const nav = { desktop: 88, tablet: 74, phone: 56 };
    // The bottom bar: how high it is, and how far its pills reach from either side
    const bar = { desktop: 116, tablet: 94, phone: 66 };
    const pills = { desktop: 373, tablet: 333, phone: 286 };
    for (const [screen, map] of SCREENS) {
      for (const planet of HOME_PLANETS) {
        const at = box(map, planet);
        expect(at.left, `${planet} on ${screen}`).toBeGreaterThan(0);
        expect(at.right, `${planet} on ${screen}`).toBeLessThan(map.width);
        expect(at.top, `${planet} on ${screen}`).toBeGreaterThan(nav[map.size]);
        const amid = at.left > pills[map.size] && at.right < map.width - pills[map.size];
        const floor = map.height - (amid ? 0 : bar[map.size]);
        expect(at.bottom, `${planet} on ${screen}`).toBeLessThan(floor);
        for (const other of HOME_PLANETS) {
          if (other === planet) continue;
          const next = box(map, other);
          const apart =
            at.right <= next.left ||
            at.left >= next.right ||
            at.bottom <= next.top ||
            at.top >= next.bottom;
          expect(apart, `${planet} by ${other} on ${screen}`).toBe(true);
        }
      }
    }
  });
});

describe("edgeLine", () => {
  it("stops short of both rings", () => {
    const { quran, story } = layout(1440, 1024).spots;
    const line = edgeLine(story, quran, LINE.desktop.gap);
    expect(Math.hypot(line.x1 - story.x, line.y1 - story.y)).toBeCloseTo(story.ring / 2 + 9.4);
    expect(Math.hypot(line.x2 - quran.x, line.y2 - quran.y)).toBeCloseTo(quran.ring / 2 + 9.4);
    expect(line.x1).toBeLessThan(line.x2);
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
    const map = layout(1440, 1024);
    const { arabic } = map.spots;
    expect(cardPlace(arabic, card, map, false).left).toBeCloseTo(arabic.x + arabic.ring / 2 + 16);
    expect(cardPlace(arabic, card, map, true).left).toBeCloseTo(
      arabic.x - arabic.ring / 2 - 16 - 254,
    );
  });

  it("goes to the other side when there is no room", () => {
    const map = layout(1440, 1024);
    const { manners } = map.spots;
    expect(cardPlace(manners, card, map, false).left).toBeCloseTo(
      manners.x - manners.ring / 2 - 16 - 254,
    );
  });

  it("stays inside every screen, between the bars", () => {
    const nav = { desktop: 88, tablet: 76, phone: 64 };
    const bar = { desktop: 116, tablet: 94, phone: 66 };
    for (const [screen, map] of SCREENS) {
      for (const planet of HOME_PLANETS) {
        const place = cardPlace(map.spots[planet], card, map, false);
        expect(place.left, screen).toBeGreaterThanOrEqual(16);
        expect(place.left + card.width, screen).toBeLessThanOrEqual(map.width - 16);
        expect(place.top, screen).toBeGreaterThanOrEqual(nav[map.size] + 8);
        if (map.height < 400) continue;
        expect(place.top + card.height, screen).toBeLessThan(map.height - bar[map.size]);
      }
    }
  });
});

describe("mapFlight", () => {
  it("crosses no planet, from the middle or from another planet", () => {
    for (const [screen, map] of SCREENS) {
      for (const from of [undefined, ...HOME_PLANETS]) {
        for (const to of HOME_PLANETS) {
          if (from === to) continue;
          const start = from ? parkSpot(from, map.spots[from], map) : map.middle.en;
          const end = parkSpot(to, map.spots[to], map);
          const path = way(mapFlight(start, end, [from, to], map));
          for (const planet of HOME_PLANETS) {
            const { x, y, ring } = map.spots[planet];
            const near = Math.min(...path.map((at) => Math.hypot(at.x - x, at.y - y)));
            const clear = near - ring / 2 - map.rocket.width / 2;
            expect(clear, `${from} → ${to} by ${planet} on ${screen}`).toBeGreaterThan(-1);
          }
        }
      }
    }
  });
});
