import { describe, expect, it } from "vitest";
import { moved } from "./arabic-plan-api";

describe("the Arabic plan's order", () => {
  it("moves an item one place up or down", () => {
    expect(moved(["W-A", "W-B", "W-C"], 1, -1)).toEqual(["W-B", "W-A", "W-C"]);
    expect(moved(["W-A", "W-B", "W-C"], 1, 1)).toEqual(["W-A", "W-C", "W-B"]);
  });

  it("leaves the list as it is at either end", () => {
    expect(moved(["W-A", "W-B"], 0, -1)).toEqual(["W-A", "W-B"]);
    expect(moved(["W-A", "W-B"], 1, 1)).toEqual(["W-A", "W-B"]);
  });
});
