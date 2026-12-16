// The rocket's flight from planet to planet on the home of ages 9–11 (Figma "Child World · 6–8",
// section "5· home space 9-11", "Planet switching · Back to Home → rocket flies Arabic → Faith"): a
// curved path that bows away from the middle of the orbit. Pure, so it is easy to test.

type Point = { x: number; y: number };

/**
 * The SVG path from one rocket spot to the next: a quadratic curve whose bend is a third of the
 * distance, on the side away from the orbit's centre, so the rocket goes round the orbit and not
 * across it.
 */
export function flightPath(from: Point, to: Point, centre: Point): string {
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  let normal = { x: -dy / length, y: dx / length };
  const outward = (mid.x - centre.x) * normal.x + (mid.y - centre.y) * normal.y;
  if (outward < 0) normal = { x: -normal.x, y: -normal.y };
  const bend = length / 3;
  const control = { x: mid.x + normal.x * bend, y: mid.y + normal.y * bend };
  const r = (n: number) => Math.round(n * 10) / 10;
  return `M ${r(from.x)} ${r(from.y)} Q ${r(control.x)} ${r(control.y)} ${r(to.x)} ${r(to.y)}`;
}
