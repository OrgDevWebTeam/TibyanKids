import { HOME_PLANETS, type HomePlanet } from "./home-world";

// The Space home's journey map (Figma "Child World · 6–8", sections "9· Space home · Journey map"
// and "9b· … tap a planet → rocket travels on the main line, orbits once, parks"): the five
// planets in a zigzag on a track that scrolls sideways, a dashed orbit line round each, and the
// main journey line through the orbits' bottom points. The rocket parks on the bottom point of
// its planet's orbit and travels only on the main line. Pure, so it is easy to test.

export type MapSize = "phone" | "tablet" | "desktop";

export type JourneyMap = {
  /** The "Journey track": its width and height. */
  width: number;
  height: number;
  /** How far the track sits above the middle of its frame (the tablet track is at -37px). */
  shift: number;
  /** The first planet's centre and the step to the next one. */
  x0: number;
  dx: number;
  /** The centre of the high planets' art (1st, 3rd and 5th) and of the low ones. */
  high: number;
  low: number;
  /** The planets against the desktop frame's (124.8px). */
  k: number;
  /** The rocket against the desktop frame's (39.38 × 76.8). */
  rocket: number;
  /** The dashed lines: their stroke and dashes. */
  stroke: number;
  dash: readonly [number, number];
};

/**
 * Each size's frame: Desktop (1440×1024, track 1660 wide, "~4.5 planets visible"), Tablet
 * (1024×768, track 1328, the desktop at 80%) and Phone landscape (844×390, track 968).
 */
export const MAPS: Record<MapSize, JourneyMap> = {
  desktop: {
    width: 1660,
    height: 1024,
    shift: 0,
    x0: 210,
    dx: 310,
    high: 389.2,
    low: 589.2,
    k: 1,
    rocket: 1,
    stroke: 2.5,
    dash: [8, 12],
  },
  tablet: {
    width: 1328,
    height: 819.2,
    shift: -11.4,
    x0: 168,
    dx: 248,
    high: 311.36,
    low: 471.36,
    k: 0.8,
    rocket: 0.8,
    stroke: 2,
    dash: [6.4, 9.6],
  },
  phone: {
    width: 968,
    height: 390,
    shift: 0,
    x0: 124,
    dx: 180,
    high: 144.12,
    low: 204.12,
    k: 0.5167,
    rocket: 0.5833,
    stroke: 2,
    dash: [8, 12],
  },
};

/** The height of each size's frame: a shorter screen draws the map smaller. */
export const FRAME_HEIGHT: Record<MapSize, number> = { phone: 390, tablet: 768, desktop: 1024 };

/** A map drawn smaller by `fit` (0–1), for screens shorter than its frame. */
export function fitMap(map: JourneyMap, fit: number): JourneyMap {
  if (fit >= 1) return map;
  return {
    ...map,
    width: map.width * fit,
    height: map.height * fit,
    shift: map.shift * fit,
    x0: map.x0 * fit,
    dx: map.dx * fit,
    high: map.high * fit,
    low: map.low * fit,
    k: map.k * fit,
    rocket: map.rocket * fit,
  };
}

/**
 * The orbit line round a planet (248 × 257.28 on desktops), its centre 10.8px under the planet's,
 * so its bottom point is 139.44px under the planet.
 */
const ORBIT = { rx: 124, ry: 128.64, dy: 10.8 };

type Point = { x: number; y: number };

/** The centre of the art of the planet at this place (0 is Arabic, 4 is Story). */
export function planetPoint(map: JourneyMap, index: number): Point {
  return { x: map.x0 + map.dx * index, y: index % 2 === 0 ? map.high : map.low };
}

/** The orbit line of the planet at this place. */
export function orbitOf(map: JourneyMap, index: number) {
  const planet = planetPoint(map, index);
  return {
    cx: planet.x,
    cy: planet.y + ORBIT.dy * map.k,
    rx: ORBIT.rx * map.k,
    ry: ORBIT.ry * map.k,
  };
}

/** Where the rocket parks by a planet: the bottom point of its orbit. */
export function parkPoint(map: JourneyMap, index: number): Point {
  const orbit = orbitOf(map, index);
  return { x: orbit.cx, y: orbit.cy + orbit.ry };
}

const r = (n: number) => Math.round(n * 100) / 100;

/**
 * The main line from one bottom point to the next: a curve that leaves and arrives level, its
 * handles halfway between the two planets (the frames' path).
 */
function segment(map: JourneyMap, from: number, to: number): string {
  const a = parkPoint(map, from);
  const b = parkPoint(map, to);
  const middle = r((a.x + b.x) / 2);
  return `C ${middle} ${r(a.y)} ${middle} ${r(b.y)} ${r(b.x)} ${r(b.y)}`;
}

/** The main journey line, through every orbit's bottom point. */
export function mainLine(map: JourneyMap): string {
  const start = parkPoint(map, 0);
  let d = `M ${r(start.x)} ${r(start.y)}`;
  for (let index = 1; index < HOME_PLANETS.length; index++) {
    d += ` ${segment(map, index - 1, index)}`;
  }
  return d;
}

/**
 * A trip: along the main line from one planet's bottom point to the other's, then once round the
 * new planet's orbit, back to its bottom point. The rocket keeps going the way it came: arriving
 * to the right it goes up the right side (anticlockwise on screen), arriving to the left up the
 * left side.
 */
export function tripPath(map: JourneyMap, from: number, to: number): string {
  const start = parkPoint(map, from);
  let d = `M ${r(start.x)} ${r(start.y)}`;
  const step = to > from ? 1 : -1;
  for (let index = from; index !== to; index += step) {
    d += ` ${segment(map, index, index + step)}`;
  }
  const orbit = orbitOf(map, to);
  const sweep = step > 0 ? 0 : 1;
  const arc = `A ${r(orbit.rx)} ${r(orbit.ry)} 0 0 ${sweep}`;
  d += ` ${arc} ${r(orbit.cx)} ${r(orbit.cy - orbit.ry)} ${arc} ${r(orbit.cx)} ${r(orbit.cy + orbit.ry)}`;
  return d;
}

/** How long the trip's last part is: once round the new planet's orbit (Ramanujan's ellipse). */
export function loopLength(map: JourneyMap, index: number): number {
  const { rx, ry } = orbitOf(map, index);
  return Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
}

/**
 * How long a trip takes, as the 9b prototype plays it: 3.74s to the next planet and 0.9s more for
 * each planet on the way (4.64, 5.53 and 6.43s).
 */
export function tripMs(from: number, to: number): number {
  return 2840 + 900 * Math.abs(to - from);
}

/** The place of a planet on the map. */
export function placeOf(planet: HomePlanet): number {
  return HOME_PLANETS.indexOf(planet);
}

/** A CSS cubic-bezier(x1, y1, x2, y2) as a function of time (0–1) to progress (0–1). */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const at = (a: number, b: number, t: number) =>
    3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (time: number) => {
    if (time <= 0) return 0;
    if (time >= 1) return 1;
    // x(t) grows with t, so halving finds the t of this time.
    let low = 0;
    let high = 1;
    for (let i = 0; i < 30; i++) {
      const t = (low + high) / 2;
      if (at(x1, x2, t) < time) low = t;
      else high = t;
    }
    return at(y1, y2, (low + high) / 2);
  };
}

/** easing/standard: cubic-bezier(0.4, 0, 0.2, 1). */
export const standardEasing = cubicBezier(0.4, 0, 0.2, 1);

/**
 * How far along its trip the rocket is: slow to leave, then at a steady speed. Fitted to 11 moments
 * of the 9b timelines (Arabic → Quran `1537:103127` and Arabic → Faith `1537:104130`), which all
 * lie within 4% of the way.
 */
export const tripEasing = cubicBezier(0.25, 0, 0.5, 0.6);
