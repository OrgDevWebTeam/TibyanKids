import { describe, expect, it } from "vitest";
import { type ApiResult } from "@/shared/api/client";
import { type FamilyPast, mergePast } from "./past-sessions";

const past = (id: string, startsAt: string): ApiResult<FamilyPast> => ({
  ok: true,
  data: {
    familyTimeZone: "Asia/Amman",
    sessions: [
      {
        id,
        kind: "weekly",
        childId: id,
        startsAt,
        endsAt: startsAt,
        title: null,
        subject: null,
        note: null,
      },
    ],
  },
});

describe("mergePast", () => {
  it("puts the children's sessions together, newest first", () => {
    const merged = mergePast([
      past("a", "2026-12-01T14:00:00.000Z"),
      past("b", "2026-12-08T14:00:00.000Z"),
      { ok: false, error: { kind: "forbidden" } },
    ]);
    expect(merged?.sessions.map(({ id }) => id)).toEqual(["b", "a"]);
    expect(merged?.familyTimeZone).toBe("Asia/Amman");
  });

  it("never shows a part of the family as the whole", () => {
    const failed = { ok: false, error: { kind: "network" } } as ApiResult<FamilyPast>;
    expect(mergePast([past("a", "2026-12-01T14:00:00.000Z"), failed])).toBeUndefined();
  });
});
