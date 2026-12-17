import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type PlanRow } from "@/features/today/plan-rows";
import {
  HOME_STORAGE_KEY,
  homePlanet,
  lastPlanet,
  missionPlanet,
  planetMissions,
  setHomePlanet,
  takeFirstVisit,
} from "./home-world";

const AYAH: PlanRow = {
  kind: "ayah",
  key: "a",
  rule: "continue_quran",
  surah: 112,
  ayah: 1,
};
const STORY: PlanRow = {
  kind: "content",
  key: "s",
  rule: "resume_lesson",
  contentId: "c1",
  title: "Sharing",
  type: "story",
  domain: "character",
};
const LESSON: PlanRow = { ...STORY, key: "l", contentId: "c2", type: "lesson", domain: "arabic" };
const NO_DOMAIN: PlanRow = { ...LESSON, key: "n", contentId: "c3", domain: undefined };
const MANNERS: PlanRow = { ...LESSON, key: "m", contentId: "c5", domain: "character" };

describe("missionPlanet", () => {
  it("puts an ayah on the Quran planet, a story on the Story planet and a lesson on its domain's", () => {
    expect(missionPlanet(AYAH)).toBe("quran");
    // A Character story is the Story planet's, as the API counts it.
    expect(missionPlanet(STORY)).toBe("future");
    expect(missionPlanet(MANNERS)).toBe("manners");
    expect(missionPlanet(LESSON)).toBe("arabic");
    expect(missionPlanet({ ...STORY, domain: "future_skills" })).toBe("future");
  });

  it("leaves a lesson with no known domain off the planets", () => {
    expect(missionPlanet(NO_DOMAIN)).toBeUndefined();
    expect(missionPlanet({ ...LESSON, domain: "space" })).toBeUndefined();
  });
});

describe("planetMissions", () => {
  it("gives a planet's missions in the plan's order, and the Story planet every story", () => {
    const future: PlanRow = { ...STORY, key: "f", contentId: "c4", domain: "future_skills" };
    const rows = [AYAH, STORY, future, NO_DOMAIN, LESSON, MANNERS];
    expect(planetMissions(rows, "quran")).toEqual([AYAH]);
    expect(planetMissions(rows, "story")).toEqual([STORY, future]);
    expect(planetMissions(rows, "manners")).toEqual([MANNERS]);
    expect(planetMissions(rows, "faith")).toEqual([]);
  });
});

describe("the home's storage", () => {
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

  it("parks the rocket on Arabic until the child flies elsewhere, per child", () => {
    expect(homePlanet("c1")).toBe("arabic");
    expect(lastPlanet("c1")).toBeUndefined();
    setHomePlanet("c1", "faith");
    expect(homePlanet("c1")).toBe("faith");
    expect(lastPlanet("c1")).toBe("faith");
    expect(homePlanet("c2")).toBe("arabic");
    setHomePlanet("c2", "story");
    expect(homePlanet("c2")).toBe("story");
  });

  it("greets each child once", () => {
    expect(takeFirstVisit("c1")).toBe(true);
    expect(takeFirstVisit("c1")).toBe(false);
    expect(takeFirstVisit("c2")).toBe(true);
  });

  it("keeps both in one record", () => {
    setHomePlanet("c1", "quran");
    takeFirstVisit("c1");
    expect(JSON.parse(localStorage.getItem(HOME_STORAGE_KEY) ?? "")).toEqual({
      planet: { c1: "quran" },
      greeted: { c1: true },
    });
  });

  it("falls back to the defaults when the record is broken", () => {
    localStorage.setItem(HOME_STORAGE_KEY, "[1]");
    expect(homePlanet("c1")).toBe("arabic");
    localStorage.setItem(HOME_STORAGE_KEY, JSON.stringify({ planet: { c1: "moon" } }));
    expect(homePlanet("c1")).toBe("arabic");
    // The Future skills planet left the map.
    localStorage.setItem(HOME_STORAGE_KEY, JSON.stringify({ planet: { c1: "future" } }));
    expect(homePlanet("c1")).toBe("arabic");
  });
});
