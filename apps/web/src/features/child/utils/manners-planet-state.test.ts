import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { journeyReducer, startJourney } from "./journey-state";
import {
  PLANET_GREETINGS_STORAGE_NAME,
  isUnderWay,
  localDay,
  planetOpening,
  progressStates,
  stoppedAtStep,
  takeDailyGreeting,
} from "./manners-planet-state";

// A small stand-in for the browser's storage (the tests run in Node).
function fakeStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
    clear: () => items.clear(),
  };
}

beforeEach(() => vi.stubGlobal("localStorage", fakeStorage()));
afterEach(() => vi.unstubAllGlobals());

const atDecision = journeyReducer(startJourney(true), { type: "next" });

describe("localDay", () => {
  it("writes the device's own day", () => {
    expect(localDay(new Date(2026, 11, 10, 23, 59))).toBe("2026-12-10");
    expect(localDay(new Date(2027, 0, 5, 0, 1))).toBe("2027-01-05");
  });
});

describe("takeDailyGreeting", () => {
  it("greets each child once a day", () => {
    expect(takeDailyGreeting("child-1", "2026-12-10")).toBe(true);
    expect(takeDailyGreeting("child-1", "2026-12-10")).toBe(false);
    expect(takeDailyGreeting("child-2", "2026-12-10")).toBe(true);
    expect(takeDailyGreeting("child-1", "2026-12-11")).toBe(true);
  });

  it("greets again when the storage holds something else or fails", () => {
    localStorage.setItem(PLANET_GREETINGS_STORAGE_NAME, "[1, 2]");
    expect(takeDailyGreeting("child-1", "2026-12-10")).toBe(true);
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    expect(takeDailyGreeting("child-1", "2026-12-10")).toBe(true);
  });
});

describe("planetOpening", () => {
  it("welcomes the child back to a journey under way, without taking the day's greeting", () => {
    const take = vi.fn(() => true);
    expect(planetOpening(atDecision, take)).toBe("welcome-back");
    expect(take).not.toHaveBeenCalled();
  });

  it("greets on the first visit of the day, and opens the step after that", () => {
    expect(planetOpening(startJourney(true), () => true)).toBe("greeting");
    expect(planetOpening(startJourney(true), () => false)).toBe("steps");
  });

  it("does not offer to resume a new or a finished journey", () => {
    expect(isUnderWay(startJourney(true))).toBe(false);
    expect(isUnderWay({ ...startJourney(true), screen: "complete" })).toBe(false);
    expect(isUnderWay(atDecision)).toBe(true);
  });
});

describe("stoppedAtStep", () => {
  it("counts the steps from 1", () => {
    expect(stoppedAtStep("story")).toBe(1);
    expect(stoppedAtStep("decision")).toBe(2);
    expect(stoppedAtStep("mission")).toBe(4);
  });
});

describe("progressStates", () => {
  it("shows every step not started while the pet says hi", () => {
    expect(progressStates("story", false)).toEqual([
      "not-started",
      "not-started",
      "not-started",
      "not-started",
    ]);
  });

  it("marks the steps before the current one as done", () => {
    expect(progressStates("activity", true)).toEqual(["done", "done", "current", "not-started"]);
    expect(progressStates("complete", true)).toEqual(["done", "done", "done", "done"]);
  });
});
