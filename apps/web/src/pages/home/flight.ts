import { standardEasing } from "./journey";

// The rocket's flight from planet to planet on the home of ages 9–11 (Figma "Child World · 6–8",
// section "5· home space 9-11", "Planet switching · Back to Home → rocket flies Arabic → Faith"): a
// curved path that bows away from the middle of the orbit. The 12–14 planet map flies the same way.

export type Point = { x: number; y: number };

/**
 * The SVG path from one rocket spot to the next: a quadratic curve whose bend is a third of the
 * distance, on the side away from the orbit's centre, so the rocket goes round the orbit and not
 * across it. `maxBend` keeps a long flight flatter.
 */
export function flightPath(from: Point, to: Point, centre: Point, maxBend = Infinity): string {
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  let normal = { x: -dy / length, y: dx / length };
  const outward = (mid.x - centre.x) * normal.x + (mid.y - centre.y) * normal.y;
  if (outward < 0) normal = { x: -normal.x, y: -normal.y };
  const bend = Math.min(length / 3, maxBend);
  const control = { x: mid.x + normal.x * bend, y: mid.y + normal.y * bend };
  const r = (n: number) => Math.round(n * 10) / 10;
  return `M ${r(from.x)} ${r(from.y)} Q ${r(control.x)} ${r(control.y)} ${r(to.x)} ${r(to.y)}`;
}

const FLIGHT_MS = 1600;

/** Flies the rocket along the path, its nose along it (1.6s, easing/standard). Returns a stop. */
export function fly(path: SVGPathElement, rocket: HTMLElement, onLand: () => void): () => void {
  const length = path.getTotalLength();
  let frame = 0;
  let begin: number | undefined;
  const step = (now: number) => {
    begin ??= now;
    const progress = Math.min(1, (now - begin) / FLIGHT_MS);
    const at = length * standardEasing(progress);
    const point = path.getPointAtLength(at);
    const ahead = path.getPointAtLength(Math.min(length, at + 1));
    const behind = path.getPointAtLength(Math.max(0, at - 1));
    const angle = (Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * 180) / Math.PI + 90;
    rocket.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -50%) rotate(${angle}deg)`;
    if (progress < 1) frame = requestAnimationFrame(step);
    else onLand();
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}
