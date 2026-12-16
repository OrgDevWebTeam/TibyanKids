import { type Locale } from "@/i18n/config";
import { type Point, flightPath } from "./flight";
import { type HomePlanet } from "./home-world";

// The 12–14 planet map's frames (Figma "14· Space home 12–14 · planet map", read from each frame's
// layers): its planets, lines, rocket and the Continue card's place. planet-map-home.tsx draws it.

export type Size = "phone" | "tablet" | "desktop";

export const FRAME: Record<Size, { width: number; height: number }> = {
  desktop: { width: 1440, height: 1024 },
  tablet: { width: 1024, height: 768 },
  phone: { width: 844, height: 390 },
};

/** A planet's ring: its centre and diameter in the English frame. */
export type Spot = { x: number; y: number; ring: number };

/**
 * The planets' rings ("CW/World planet · …", In progress), in each English frame. Their layer,
 * "Planet map · constellation", starts under the nav bar: 96, 82 and 64px down the frame.
 */
export const SPOTS: Record<Size, Record<HomePlanet, Spot>> = {
  desktop: {
    story: { x: 216.2, y: 321.2, ring: 166.4 },
    quran: { x: 719.52, y: 274.52, ring: 183.04 },
    manners: { x: 1224.2, y: 321.2, ring: 166.4 },
    arabic: { x: 461.2, y: 663.2, ring: 166.4 },
    faith: { x: 979.2, y: 663.2, ring: 166.4 },
  },
  tablet: {
    story: { x: 153.8, y: 250.8, ring: 119.6 },
    quran: { x: 511.78, y: 215.78, ring: 131.56 },
    manners: { x: 870.8, y: 250.8, ring: 119.6 },
    arabic: { x: 327.8, y: 507.8, ring: 119.6 },
    faith: { x: 696.8, y: 507.8, ring: 119.6 },
  },
  phone: {
    story: { x: 126.4, y: 133.4, ring: 72.8 },
    quran: { x: 422.04, y: 119.04, ring: 80.08 },
    manners: { x: 717.4, y: 133.4, ring: 72.8 },
    arabic: { x: 270.4, y: 238.4, ring: 72.8 },
    faith: { x: 574.4, y: 238.4, ring: 72.8 },
  },
};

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

/**
 * The rocket's size, and its centre in each language's frame before its first flight; there it leans
 * 28° to the line's end.
 */
export const ROCKET: Record<
  Size,
  { width: number; height: number } & Record<Locale, { x: number; y: number }>
> = {
  desktop: {
    width: 57.44,
    height: 112,
    en: { x: 689.7, y: 514.9 },
    ar: { x: 742.6, y: 487.9 },
  },
  tablet: {
    width: 36.92,
    height: 72,
    en: { x: 493.2, y: 395.5 },
    ar: { x: 527.2, y: 378.5 },
  },
  phone: {
    width: 20.51,
    height: 40,
    en: { x: 411.7, y: 192.5 },
    ar: { x: 430.5, y: 182.5 },
  },
};

/** The units of the journey map's planet (its ring is 177.84 of them). */
export const RING_UNITS = 177.84;

/** The two planets of the lower row. */
const LOWER: ReadonlySet<HomePlanet> = new Set(["arabic", "faith"]);

/**
 * Where the rocket parks by a planet, on the side of the open middle: under the name of an upper
 * planet, over the ring of a lower one. So no flight crosses a planet, and the card has its room.
 */
export function parkSpot(planet: HomePlanet, spot: Spot, size: Size): Point {
  const unit = spot.ring / RING_UNITS;
  const half = ROCKET[size].height / 2;
  return {
    x: spot.x,
    y: LOWER.has(planet) ? spot.y - 110 * unit - half : spot.y + 132 * unit + half,
  };
}

/**
 * The rocket's way through the open middle: the 9–11 curve, flatter to pass between the two rows.
 * It bows up, away from the lower planets, and more between two upper ones, to pass over them;
 * between the two lower ones it bows down, away from Quran.
 */
export function mapFlight(from: Point, to: Point, planets: [HomePlanet?, HomePlanet?], size: Size) {
  const frame = FRAME[size];
  const lower = planets.filter((planet) => planet && LOWER.has(planet)).length;
  const centre = { x: frame.width / 2, y: lower === 2 ? 0 : frame.height };
  return flightPath(from, to, centre, SPOTS[size].story.ring * (lower ? 0.3 : 0.6));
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

/** Where the card goes: after the ring (on the left in Arabic), or the other side when no room. */
export function cardPlace(
  spot: Spot,
  card: { width: number; height: number },
  size: Size,
  rtl: boolean,
): { left: number; top: number } {
  const frame = FRAME[size];
  const gap = CARD_GAP[size];
  const right = spot.x + spot.ring / 2 + gap;
  const left = spot.x - spot.ring / 2 - gap - card.width;
  const [after, before] = rtl ? [left, right] : [right, left];
  const fits = (at: number) => at >= 16 && at + card.width <= frame.width - 16;
  const top = spot.y - card.height / 2;
  return {
    left: fits(after) ? after : before,
    top: Math.max(NAV_BOTTOM[size] + 8, Math.min(top, frame.height - card.height - 8)),
  };
}
