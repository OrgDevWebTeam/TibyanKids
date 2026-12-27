import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PETS_STORAGE_NAME, choosePet, chosenPet } from "./pet-choice";

describe("the pet choice", () => {
  // Tests run in Node, which has no localStorage: an in-memory stand-in with the same methods.
  const items = new Map<string, string>();
  beforeEach(() => {
    items.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is kept per child", () => {
    expect(chosenPet("c1")).toBeUndefined();
    choosePet("c1", "cat");
    choosePet("c2", "bird");
    choosePet("c1", "dog");
    expect(chosenPet("c1")).toBe("dog");
    expect(chosenPet("c2")).toBe("bird");
    expect(chosenPet("c3")).toBeUndefined();
  });

  it("ignores stored values that are not a pet", () => {
    items.set(PETS_STORAGE_NAME, JSON.stringify({ c1: "dragon", c2: 3 }));
    expect(chosenPet("c1")).toBeUndefined();
    expect(chosenPet("c2")).toBeUndefined();
    items.set(PETS_STORAGE_NAME, "{not json");
    expect(chosenPet("c1")).toBeUndefined();
    items.set(PETS_STORAGE_NAME, JSON.stringify(["cat"]));
    choosePet("c1", "rabbit");
    expect(chosenPet("c1")).toBe("rabbit");
  });

  it("keeps working when storage fails", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    expect(() => choosePet("c1", "cat")).not.toThrow();
    expect(chosenPet("c1")).toBeUndefined();
  });
});
