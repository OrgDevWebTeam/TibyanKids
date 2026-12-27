import { describe, expect, it } from "vitest";
import {
  type PlanetItem,
  canDrop,
  movedTo,
  placed,
  shelfName,
  shelfOf,
  withLevelOrder,
} from "./planet-order";

describe("the order of a planet's content", () => {
  const ids = ["a", "b", "c", "d"];

  it("drops an item before or after another", () => {
    expect(placed(ids, "d", "a", "before")).toEqual(["d", "a", "b", "c"]);
    expect(placed(ids, "a", "d", "after")).toEqual(["b", "c", "d", "a"]);
    expect(placed(ids, "a", "c", "before")).toEqual(["b", "a", "c", "d"]);
  });

  it("gives the same list back when nothing moved, so nothing is saved", () => {
    expect(placed(ids, "b", "b", "after")).toBe(ids);
    expect(placed(ids, "b", "a", "after")).toBe(ids);
    expect(placed(ids, "b", "c", "before")).toBe(ids);
  });

  it("moves to the first and last places, and one up or down", () => {
    expect(movedTo(ids, 2, "first")).toEqual(["c", "a", "b", "d"]);
    expect(movedTo(ids, 1, "last")).toEqual(["a", "c", "d", "b"]);
    expect(movedTo(ids, 1, "up")).toEqual(["b", "a", "c", "d"]);
    expect(movedTo(ids, 1, "down")).toEqual(["a", "c", "b", "d"]);
    expect(movedTo(ids, 0, "up")).toEqual(ids);
  });

  it("moves lessons only between Faith and Manners", () => {
    expect(canDrop("faith:beginner", { planet: "character" })).toBe(true);
    expect(canDrop("faith:beginner", { planet: "character", level: "advanced" })).toBe(true);
    expect(canDrop("faith:beginner", { planet: "faith", level: "advanced" })).toBe(true);
    expect(canDrop("faith:beginner", { planet: "faith", level: "beginner" })).toBe(false);
    expect(canDrop("faith:beginner", { planet: "story" })).toBe(false);
    expect(canDrop("story:beginner", { planet: "story", level: "advanced" })).toBe(false);
    expect(canDrop("quran", { planet: "faith" })).toBe(false);
    // A task: any planet but Story, never a level. A family task stays a family task.
    expect(canDrop("tasks:faith", { planet: "quran" })).toBe(true);
    expect(canDrop("tasks:faith", { planet: "family" })).toBe(false);
    expect(canDrop("tasks:family", { planet: "quran" })).toBe(false);
    expect(canDrop("tasks:faith", { planet: "faith" })).toBe(false);
    expect(canDrop("tasks:faith", { planet: "story" })).toBe(false);
    expect(canDrop("tasks:faith", { planet: "character", level: "beginner" })).toBe(false);
  });
});

describe("a planet's levels", () => {
  it("names each level's list, and one for what has no level yet", () => {
    for (const shelf of [
      { planet: "faith", level: "advanced" },
      { planet: "story", level: null },
    ] as const) {
      expect(shelfOf(shelfName(shelf))).toEqual(shelf);
    }
    expect(shelfOf("arabic-beginner")).toBeNull();
  });

  it("orders one level and leaves the others in their places", () => {
    const items = [
      ["a", "beginner"],
      ["x", "advanced"],
      ["b", "beginner"],
      ["c", "beginner"],
    ].map(([id, level]) => ({ id, level }) as PlanetItem);
    expect(withLevelOrder(items, "beginner", ["c", "a", "b"])).toEqual(["c", "x", "a", "b"]);
  });
});
