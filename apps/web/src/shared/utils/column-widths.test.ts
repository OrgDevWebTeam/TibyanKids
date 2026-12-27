import { describe, expect, it } from "vitest";
import { MIN_COLUMN, readWidths, resized, totalWidth } from "./column-widths";

describe("column widths", () => {
  it("reads what was saved, only for a table with the same columns", () => {
    expect(readWidths("[100,null,200]", 3)).toEqual([100, null, 200]);
    expect(readWidths("[100,200]", 3)).toBeUndefined();
    for (const bad of [null, "", "{", "{}", "[1]", '["100"]', "[99999]"])
      expect(readWidths(bad)).toBeUndefined();
  });

  it("changes one column and never makes it too narrow", () => {
    expect(resized([100, 200, null], 1, 260.4)).toEqual([100, 260, null]);
    expect(resized([100, 200], 0, -50)).toEqual([MIN_COLUMN, 200]);
  });

  it("adds the columns up, with room for a hidden one", () => {
    expect(totalWidth([100, 200])).toBe(300);
    expect(totalWidth([100, null])).toBe(220);
  });
});
