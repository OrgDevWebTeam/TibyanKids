/** The narrowest a column can be made: its checkbox or icon still fits. */
export const MIN_COLUMN = 48;
/** A column that was hidden when the others were sized, on a wider screen. */
const UNKNOWN_COLUMN = 120;

/** Each column's width in pixels; null for one that was hidden and has none yet. */
export type ColumnWidths = (number | null)[];

/** Saved widths, or undefined when they are missing, damaged or of a table with other columns. */
export function readWidths(saved: string | null, columns?: number): ColumnWidths | undefined {
  try {
    const value: unknown = JSON.parse(saved ?? "null");
    if (!Array.isArray(value) || (columns !== undefined && value.length !== columns)) return;
    const good = value.every(
      (width) => width === null || (Number.isFinite(width) && width >= MIN_COLUMN && width < 5000),
    );
    return good ? (value as ColumnWidths) : undefined;
  } catch {
    return undefined;
  }
}

/** The widths with one column changed; the others keep theirs, so only the table grows. */
export const resized = (widths: ColumnWidths, index: number, width: number): ColumnWidths =>
  widths.map((old, i) => (i === index ? Math.max(MIN_COLUMN, Math.round(width)) : old));

/** All the columns together. */
export const totalWidth = (widths: ColumnWidths) =>
  widths.reduce<number>((sum, width) => sum + (width ?? UNKNOWN_COLUMN), 0);
