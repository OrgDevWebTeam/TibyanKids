import { describe, expect, it } from "vitest";
import { pageList, pageRange, shortId } from "./audit-format";

describe("pageList", () => {
  it("shows every page when there are few", () => {
    expect(pageList(1, 4)).toEqual([1, 2, 3, 4]);
  });

  it("shows the first pages and the last, as in the design (1 2 3 … 151)", () => {
    expect(pageList(1, 151)).toEqual([1, 2, 3, "gap", 151]);
  });

  it("keeps the pages around the current one", () => {
    expect(pageList(9, 2411)).toEqual([1, 2, 3, "gap", 8, 9, 10, "gap", 2411]);
    expect(pageList(151, 151)).toEqual([1, 2, 3, "gap", 150, 151]);
  });
});

describe("shortId", () => {
  it("keeps the last six characters", () => {
    expect(shortId("6b1977c6d266eb8f371fbb2d")).toBe("…1fbb2d");
    expect(shortId("abc")).toBe("abc");
  });
});

describe("pageRange", () => {
  it("gives the first and last row of a page", () => {
    expect(pageRange(1, 20, 1204)).toEqual({ from: 1, to: 20 });
    expect(pageRange(61, 20, 1204)).toEqual({ from: 1201, to: 1204 });
    expect(pageRange(1, 20, 0)).toEqual({ from: 0, to: 0 });
  });
});
