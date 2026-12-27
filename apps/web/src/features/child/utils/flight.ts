import { standardEasing } from "./journey";

// The rocket's flight from planet to planet on the home of ages 9–11 (Figma "Child World · 6–8",
// section "5· home space 9-11", "Planet switching · Back to Home → rocket flies Arabic → Faith"): a
// curved path through the open middle of the orbit. The 12–14 planet map flies the same way.

export type Point = { x: number; y: number };

/**
 * The SVG path from one rocket spot to the next, as the frame's "Flight path" (615:56318): a
 * quadratic curve whose bend is 0.4 of the distance, on the side of the orbit's middle, so the
 * rocket keeps clear of the planets between the two. `maxBend` keeps a long flight flatter.
 */
export function flightPath(from: Point, to: Point, middle: Point, maxBend = Infinity): string {
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  let normal = { x: -dy / length, y: dx / length };
  const inward = (middle.x - mid.x) * normal.x + (middle.y - mid.y) * normal.y;
  if (inward < 0) normal = { x: -normal.x, y: -normal.y };
  const bend = Math.min(length * 0.4, maxBend);
  const control = { x: mid.x + normal.x * bend, y: mid.y + normal.y * bend };
  const r = (n: number) => Math.round(n * 10) / 10;
  return `M ${r(from.x)} ${r(from.y)} Q ${r(control.x)} ${r(control.y)} ${r(to.x)} ${r(to.y)}`;
}

const FLIGHT_MS = 1600;

/** The part of the flight's time the rocket takes to turn to its path, and to stand up again. */
const TURN = 0.25;

/** How the parked rocket stands: its lean in degrees (0 is nose up) and its size. */
export type Pose = { angle: number; scale: number };
const UPRIGHT: Pose = { angle: 0, scale: 1 };

/** The same direction as `angle`, by the turn nearest to `other`: 350° next to 10° is −10°. */
const nearest = (angle: number, other: number) => angle + 360 * Math.round((other - angle) / 360);

const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * Flies the rocket along the path in 1.6s (easing/standard). It leaves as it stood, turns its nose
 * to the path, and stands up again as it lands, with no jump at either end. Returns a stop.
 */
export function fly(
  path: SVGPathElement,
  rocket: HTMLElement,
  onLand: () => void,
  start = UPRIGHT,
  end = UPRIGHT,
): () => void {
  const length = path.getTotalLength();
  let frame = 0;
  let begin: number | undefined;
  let heading = start.angle;
  let landing: number | undefined;

  const place = (time: number) => {
    const way = standardEasing(time);
    const at = length * way;
    const point = path.getPointAtLength(at);
    const ahead = path.getPointAtLength(Math.min(length, at + 1));
    const behind = path.getPointAtLength(Math.max(0, at - 1));
    const along = (Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * 180) / Math.PI + 90;
    heading = nearest(along, heading);
    let angle = heading;
    if (time < TURN) angle = start.angle + (heading - start.angle) * smooth(time / TURN);
    if (time > 1 - TURN) {
      landing ??= nearest(end.angle, heading);
      angle = landing + (heading - landing) * smooth((1 - time) / TURN);
    }
    const scale = start.scale + (end.scale - start.scale) * way;
    rocket.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -50%) rotate(${angle}deg) scale(${scale})`;
  };

  const step = (now: number) => {
    begin ??= now;
    const time = Math.min(1, (now - begin) / FLIGHT_MS);
    place(time);
    if (time < 1) frame = requestAnimationFrame(step);
    else onLand();
  };
  // At its place from the first paint
  place(0);
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}
