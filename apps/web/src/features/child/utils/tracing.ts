// Tracing a letter: how much of its shape the finger has passed over. Works for any letter, from
// the pixels of its glyph, so no letter needs its own drawing.

export type Point = { x: number; y: number };

/** The tracing panel's own units (Desktop's 480×384 panel). */
export const PANEL = { width: 480, height: 384 };
/** Half the width of the yellow line: wider than the letter's strokes, so a near miss counts. */
export const BRUSH = 36;
/** The share of the letter to pass over: small corners a finger misses do not hold a child back. */
const ENOUGH = 0.92;
/** The box the letter is fitted in, inside the panel. */
const FIT = { width: 260, height: 220 };
const GRID = 8;

export type LetterShape = {
  fontSize: number;
  /** Where the text starts: its left edge and its baseline. */
  x: number;
  y: number;
  /** Points all over the letter's shape. */
  points: Point[];
  /** Where the finger waits: the right end of the letter's main stroke, where writing starts. */
  start: Point;
};

/** Fits a letter in the panel and samples its shape; undefined when the browser cannot draw it. */
export function measureLetter(
  letter: string,
  fontFamily: string,
  fontWeight: number,
): LetterShape | undefined {
  const canvas = document.createElement("canvas");
  canvas.width = PANEL.width;
  canvas.height = PANEL.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return undefined;
  context.direction = "ltr";
  context.textAlign = "left";
  const probe = 200;
  context.font = `${fontWeight} ${probe}px ${fontFamily}`;
  const box = context.measureText(letter);
  const width = box.actualBoundingBoxLeft + box.actualBoundingBoxRight;
  const height = box.actualBoundingBoxAscent + box.actualBoundingBoxDescent;
  if (!(width > 0 && height > 0)) return undefined;
  const scale = Math.min(FIT.width / width, FIT.height / height);
  const fontSize = probe * scale;
  const x = (PANEL.width - width * scale) / 2 + box.actualBoundingBoxLeft * scale;
  const y = (PANEL.height - height * scale) / 2 + box.actualBoundingBoxAscent * scale;
  context.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
  context.fillText(letter, x, y);

  const { data } = context.getImageData(0, 0, PANEL.width, PANEL.height);
  const points: Point[] = [];
  for (let py = GRID / 2; py < PANEL.height; py += GRID) {
    for (let px = GRID / 2; px < PANEL.width; px += GRID) {
      if ((data[(py * PANEL.width + px) * 4 + 3] ?? 0) > 128) points.push({ x: px, y: py });
    }
  }
  const [first] = points;
  if (!first) return undefined;
  const start = points.reduce(
    (best, point) => (point.x - point.y / 2 > best.x - best.y / 2 ? point : best),
    first,
  );
  return { fontSize, x, y, points, start };
}

/** The points still to trace after the finger moved straight from one place to another. */
export function leftAfter(points: readonly Point[], from: Point, to: Point): Point[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = dx * dx + dy * dy;
  return points.filter((point) => {
    const along =
      length === 0
        ? 0
        : Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / length));
    return Math.hypot(point.x - from.x - along * dx, point.y - from.y - along * dy) > BRUSH;
  });
}

/** Whether enough of the letter was drawn. */
export const isTraced = (total: number, left: number): boolean =>
  total > 0 && (total - left) / total >= ENOUGH;
