import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "@/lib/api/client";
import { getRewards } from "./rewards-api";

vi.mock("@/lib/api/client", () => ({ apiRequest: vi.fn() }));

beforeEach(() => vi.mocked(apiRequest).mockReset());

const answer = (level: { name: string }) => ({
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
  it("reads the XP, the level's name and the streak", async () => {
    vi.mocked(apiRequest).mockResolvedValue(answer({ name: "intermediate" }));
    const result = await getRewards("t", "c1");
    expect(result.ok && result.data).toMatchObject({
      xp: 240,
      level: "intermediate",
      streak: 3,
      activeToday: true,
    });
  });

  it("shows a level it does not know as the first one", async () => {
    vi.mocked(apiRequest).mockResolvedValue(answer({ name: "expert" }));
    const result = await getRewards("t", "c1");
    expect(result.ok && result.data.level).toBe("beginner");
  });
});
