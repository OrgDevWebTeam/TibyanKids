// The rocket's flight from planet to planet (Figma "Child World · 6–8", section "5· Revised home
// space", "Planet switching · Back to Home → rocket flies Arabic → Faith"): a curved path that
// bows away from the middle of the orbit, and the easing it is flown on. Pure, so it is easy to
// test.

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
