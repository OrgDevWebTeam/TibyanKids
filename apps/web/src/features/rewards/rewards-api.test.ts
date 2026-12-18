import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "@/lib/api/client";
import { getRewards, levelOrder, levelShare } from "./rewards-api";

vi.mock("@/lib/api/client", () => ({ apiRequest: vi.fn() }));

beforeEach(() => vi.mocked(apiRequest).mockReset());

const answer = (level: Record<string, number | string | boolean>) => ({
  ok: true as const,
  data: {
    rewards: {
      xp: { total: 240, today: 20 },
      level,
      streak: { current: 3, longest: 5, activeToday: true },
      week: [],
    },
  },
});

describe("the child's rewards (docs/contracts/child-level.md)", () => {
  it("reads the level's XP bar", async () => {
    vi.mocked(apiRequest).mockResolvedValue(
      answer({ name: "intermediate", xp: 20, xpNeeded: 60, waitingForTeacher: true }),
    );
    const result = await getRewards("t", "c1");
    expect(result.ok && result.data).toMatchObject({
      xp: 240,
      level: "intermediate",
      levelXp: 20,
      levelXpNeeded: 60,
      levelWaiting: true,
      streak: 3,
      activeToday: true,
    });
  });

  it("shows an empty bar, and a level it does not know as the first one", async () => {
    vi.mocked(apiRequest).mockResolvedValue(answer({ name: "expert" }));
    const result = await getRewards("t", "c1");
    expect(
      result.ok && [result.data.level, result.data.levelXp, result.data.levelXpNeeded],
    ).toEqual(["beginner", 0, 0]);
    expect(["beginner", "intermediate", "advanced"].map((l) => levelOrder(l as never))).toEqual([
      1, 2, 3,
    ]);
  });

  it("fills the bar to the end of the level, never past it", () => {
    expect(levelShare({ levelXp: 15, levelXpNeeded: 60 })).toBe(0.25);
    expect(levelShare({ levelXp: 60, levelXpNeeded: 60 })).toBe(1);
    expect(levelShare({ levelXp: 70, levelXpNeeded: 60 })).toBe(1);
    expect(levelShare({ levelXp: 0, levelXpNeeded: 0 })).toBe(0);
  });
});
