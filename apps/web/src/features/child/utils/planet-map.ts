import { type Locale } from "@/shared/i18n/config";
import { type Point, flightPath } from "./flight";
import { type HomePlanet } from "./home-world";

// The 12–14 planet map (Figma "14· Space home 12–14 · planet map"): where its planets, lines, rocket
// and Continue card go. planet-map-home.tsx draws it.
//
// The frames' planets (a ring of 166px at 1440×1024) were too small, and their group stood in the
// middle of a wide screen. As asked in the review, the design's constellation is laid out over the
// whole screen instead, with the largest planets it holds: Story and Manners at the two sides,
// Quran in the middle a little above them, Arabic and Faith below.

export type Size = "phone" | "tablet" | "desktop";

/** A planet's ring: its centre and diameter on the English screen. */
export type Spot = { x: number; y: number; ring: number };

export type MapLayout = {
  size: Size;
  width: number;
  height: number;
  spots: Record<HomePlanet, Spot>;
  rocket: { width: number; height: number };
  /** The rocket's centre before its first flight; there it leans 28° to the line's end. */
  middle: Record<Locale, Point>;
};

/** The units of the journey map's planet (its ring is 177.84 of them). */
export const RING_UNITS = 177.84;

/** Quran's ring is a tenth larger than the others, as in the frames. */
const QURAN = 1.1;

/**
 * What stays clear on each size: under the nav bar, over the bottom bar's pills, between them (the
 * widest of its two sides), at the screen's sides, and for a percentage over its ring.
 */
const CLEAR: Record<
  Size,
  { nav: number; bar: number; pills: number; side: number; percent: number }
> = {
  desktop: { nav: 94, bar: 122, pills: 377, side: 64, percent: 19.2 },
  tablet: { nav: 80, bar: 100, pills: 338, side: 40, percent: 19.2 },
  phone: { nav: 62, bar: 72, pills: 290, side: 48, percent: 10 },
};

/** The lower row's gap to the screen's edge when it stands between the pills. */
const FLOOR = 12;

/**
 * One of the planets' units in pixels: the largest that keeps the planets, their names and the
 * rocket's way between the two rows clear of one another (planet-map.test.ts tries many screens).
 * Up to 1.4, a ring of 249px, and more on a screen wider than 1920px.
 */
function mapUnit(size: Size, width: number, height: number): number {
  const { nav, bar, pills, side, percent } = CLEAR[size];
  const rows = height - nav - 3 * percent - 4;
  // The lower row stands over the bottom bar or, on a low screen, between its pills
  const over = (rows - bar) / 500;
  const amid = Math.min((rows - FLOOR) / 500, (width * 0.479 - pills - 8) / 206);
  const unit = Math.min(
    1.4 * Math.max(1, width / 1920),
    Math.max(over, amid),
    (width / 2 - side - 10) / 295,
    (width + height - 350) / 1230,
  );
  // A window too small for any planet still shows them
  return Math.max(0.25, unit);
}

/** The map on a screen, in English: Arabic mirrors the planets. */
export function mapLayout(size: Size, width: number, height: number): MapLayout {
  const { nav, bar, pills, side, percent } = CLEAR[size];
  const unit = mapUnit(size, width, height);
  const ring = RING_UNITS * unit;

  // The highest Quran, and the lower row over the bottom bar. The height left over opens the rows
  // and their sides; with none, the lower row goes down between the bar's pills.
  const top = nav + percent + 92.3 * QURAN * unit;
  const bottom = height - bar - 130.5 * unit;
  const spare = Math.max(0, bottom - top - 260 * unit);
  const upper = top + 35 * unit + spare * 0.3;
  const lower = Math.max(bottom - spare * 0.3, top + 260 * unit + 2 * percent + 4);
  const quran = upper - Math.min(35 * unit + spare * 0.12, 55 * unit);

  const edge = side + 98 * unit;
  const inner = Math.max(width * 0.32, lower > bottom + 1 ? pills + 96 * unit : 0);
  const rocketHeight = 80 * unit;
  const rest = Math.max(quran + 190 * unit, quran + (lower - quran) * 0.62);
  return {
    size,
    width,
    height,
    spots: {
      story: { x: edge, y: upper, ring },
      quran: { x: width / 2, y: quran, ring: ring * QURAN },
      manners: { x: width - edge, y: upper, ring },
      arabic: { x: inner, y: lower, ring },
      faith: { x: width - inner, y: lower, ring },
    },
    rocket: { width: (rocketHeight * 57.44) / 112, height: rocketHeight },
    middle: { en: { x: width * 0.479, y: rest }, ar: { x: width * 0.5157, y: rest } },
  };
}

/** The lines ("Line · Story → Quran", …): text/secondary at 50%, stopping short of each ring. */
export const EDGES: readonly (readonly [HomePlanet, HomePlanet])[] = [
  ["story", "quran"],
  ["quran", "manners"],
  ["manners", "faith"],
  ["faith", "arabic"],
  ["arabic", "story"],
];

export const LINE: Record<Size, { stroke: number; gap: number }> = {
  desktop: { stroke: 3, gap: 9.4 },
  tablet: { stroke: 2, gap: 9.8 },
  phone: { stroke: 2, gap: 10.4 },
};

/** The two planets of the lower row. */
const LOWER: ReadonlySet<HomePlanet> = new Set(["arabic", "faith"]);

/**
 * Where the rocket parks by a planet, on the side of the open middle: under the name of an upper
 * planet, over the ring of a lower one. So no flight crosses a planet, and the card has its room.
 */
export function parkSpot(planet: HomePlanet, spot: Spot, map: MapLayout): Point {
  const unit = spot.ring / RING_UNITS;
  const half = map.rocket.height / 2;
  return {
    x: spot.x,
    y: LOWER.has(planet)
      ? spot.y - 96 * unit - CLEAR[map.size].percent - 4 - half
      : spot.y + 134 * unit + half,
  };
}

/**
 * The rocket's way through the open middle: the 9–11 curve, flatter to pass between the two rows.
 * It bends up, away from the lower planets, and more between two upper ones, to pass over them;
 * between the two lower ones it bends down a little, away from Quran.
 */
export function mapFlight(
  from: Point,
  to: Point,
  planets: [HomePlanet?, HomePlanet?],
  map: MapLayout,
) {
  const lower = planets.filter((planet) => planet && LOWER.has(planet)).length;
  const side = { x: map.width / 2, y: lower === 2 ? map.height : 0 };
  return flightPath(from, to, side, map.spots.story.ring * ([0.8, 0.25, 0.1][lower] ?? 0));
}

/** The Continue card's gap after the chosen planet's ring, and where the nav bar ends. */
const CARD_GAP: Record<Size, number> = { phone: 8, tablet: 12, desktop: 16 };
const NAV_BOTTOM: Record<Size, number> = { phone: 64, tablet: 76, desktop: 88 };

/** A line between two rings, short of each by the gap. */
export function edgeLine(from: Spot, to: Spot, gap: number) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  const ux = dx / length;
  const uy = dy / length;
  const start = from.ring / 2 + gap;
  const end = length - to.ring / 2 - gap;
  return {
    x1: from.x + ux * start,
    y1: from.y + uy * start,
    x2: from.x + ux * end,
    y2: from.y + uy * end,
  };
}

/**
 * Where the card goes: after the ring (on the left in Arabic), or the other side when no room, and
 * over the bottom bar.
 */
export function cardPlace(
  spot: Spot,
  card: { width: number; height: number },
  map: MapLayout,
  rtl: boolean,
): { left: number; top: number } {
  const gap = CARD_GAP[map.size];
  const last = map.width - card.width - 16;
  const right = spot.x + spot.ring / 2 + gap;
  const left = spot.x - spot.ring / 2 - gap - card.width;
  const [after, before] = rtl ? [left, right] : [right, left];
  const fits = (at: number) => at >= 16 && at <= last;
  const top = spot.y - card.height / 2;
  return {
    // On an upright screen it has room on neither side, and stays inside the screen
    left: Math.max(16, Math.min(fits(after) ? after : before, last)),
    top: Math.max(
      NAV_BOTTOM[map.size] + 8,
      Math.min(top, map.height - CLEAR[map.size].bar - card.height),
    ),
  };
}
