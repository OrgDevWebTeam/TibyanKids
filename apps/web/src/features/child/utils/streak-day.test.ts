import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type Streak,
  STREAK_STORAGE_KEY,
  isMilestone,
  keepCelebrated,
  shouldCelebrate,
  weekOf,
} from "./streak-day";

const LAYLA = "c00000000000000000000001";

/** The API's last 7 days up to `today`, with the last `active` ones done. */
function lastDays(today: string, active: number) {
  return Array.from({ length: 7 }, (_, index) => ({
    date: new Date(Date.parse(today) - (6 - index) * 86_400_000).toISOString().slice(0, 10),
    active: index >= 7 - active,
  }));
}

const rewards = (more: Partial<Streak> = {}): Streak => ({
  streak: 5,
  activeToday: true,
  week: lastDays("2026-12-18", 5),
  ...more,
});

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("isMilestone", () => {
  it("is every seventh day", () => {
    expect([0, 1, 6, 7, 8, 14, 21].filter(isMilestone)).toEqual([7, 14, 21]);
  });
});

describe("weekOf", () => {
  it("goes from Monday to Sunday, as in the design: five done, then the next day", () => {
    // 2026-12-18 is a Friday.
    const week = weekOf(lastDays("2026-12-18", 5));
    expect(week.map((day) => day.state)).toEqual([
      ...Array<string>(5).fill("done"),
      "next",
      "empty",
    ]);
    expect(week[0]?.date).toBe("2026-12-14");
    expect(week[6]?.date).toBe("2026-12-20");
  });

  it("leaves last week's days out on a Monday", () => {
    expect(weekOf(lastDays("2026-12-14", 7)).map((day) => day.state)).toEqual([
      "done",
      "next",
      ...Array<string>(5).fill("empty"),
    ]);
  });

  it("has no next day on a Sunday, and waits for today before it is done", () => {
    expect(weekOf(lastDays("2026-12-20", 7)).every((day) => day.state === "done")).toBe(true);
    const friday = lastDays("2026-12-18", 5).map((day, index) =>
      index === 6 ? { ...day, active: false } : day,
    );
    expect(weekOf(friday)[4]?.state).toBe("next");
    expect(weekOf([])).toEqual([]);
  });
});

describe("shouldCelebrate", () => {
  it("celebrates once a day for each child", () => {
    expect(shouldCelebrate(LAYLA, rewards())).toBe(true);
    keepCelebrated(LAYLA, "2026-12-18");
    expect(shouldCelebrate(LAYLA, rewards())).toBe(false);
    expect(shouldCelebrate("c00000000000000000000002", rewards())).toBe(true);
    expect(shouldCelebrate(LAYLA, rewards({ week: lastDays("2026-12-19", 6) }))).toBe(true);
  });

  it("waits for something done today, and for the API", () => {
    expect(shouldCelebrate(LAYLA, rewards({ activeToday: false }))).toBe(false);
    expect(shouldCelebrate(LAYLA, rewards({ week: [] }))).toBe(false);
    expect(shouldCelebrate(LAYLA, undefined)).toBe(false);
  });

  it("reads a broken record as unseen data, and never shows without storage", () => {
    store.set(STREAK_STORAGE_KEY, "[]");
    expect(shouldCelebrate(LAYLA, rewards())).toBe(true);
    vi.stubGlobal("localStorage", undefined);
    expect(shouldCelebrate(LAYLA, rewards())).toBe(false);
  });
});
