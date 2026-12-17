import { describe, expect, it } from "vitest";
import { lessonState } from "./session-parts";

describe("lessonState", () => {
  const startsAt = "2026-12-03T14:00:00.000Z";
  const endsAt = "2026-12-03T14:30:00.000Z";

  it("is upcoming before the start, live until the end, then ended", () => {
    expect(lessonState(startsAt, endsAt, new Date("2026-12-03T13:59:00.000Z"))).toBe("upcoming");
    expect(lessonState(startsAt, endsAt, new Date(startsAt))).toBe("live");
    expect(lessonState(startsAt, endsAt, new Date("2026-12-03T14:29:00.000Z"))).toBe("live");
    expect(lessonState(startsAt, endsAt, new Date(endsAt))).toBe("ended");
  });
});
