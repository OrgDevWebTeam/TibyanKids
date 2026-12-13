import { describe, expect, it } from "vitest";
import { recitationLevel, toRecitationCheck } from "./quran-api";

describe("toRecitationCheck", () => {
  it("reads a checked attempt", () => {
    const check = toRecitationCheck({
      ok: true,
      data: {
        status: "success",
        attempt: { _id: "a1", result: { decision: "error", findings: [] } },
      },
    });
    expect(check).toEqual({
      ok: true,
      data: { kind: "checked", attemptId: "a1", decision: "error", findings: [] },
    });
  });

  it("asks to record again when the recording was not clear (200)", () => {
    expect(
      toRecitationCheck({ ok: true, data: { status: "record_again", reason: "silent" } }),
    ).toEqual({ ok: true, data: { kind: "record-again", reason: "silent" } });
  });

  it("asks to record again when the checker refused the audio (422)", () => {
    const check = toRecitationCheck({
      ok: false,
      error: {
        kind: "invalid",
        status: 422,
        body: { status: "record_again", reason: "too_short" },
      },
    });
    expect(check).toEqual({ ok: true, data: { kind: "record-again", reason: "too_short" } });
  });

  it("keeps any other failure", () => {
    const failure = { ok: false as const, error: { kind: "forbidden" as const, status: 403 } };
    expect(toRecitationCheck(failure)).toBe(failure);
  });
});

describe("recitationLevel", () => {
  it("follows the API's level-up rule: 0–1 beginner, 2–3 intermediate, 4–5 advanced", () => {
    expect([0, 1, 2, 3, 4, 5].map(recitationLevel)).toEqual([
      "beginner",
      "beginner",
      "intermediate",
      "intermediate",
      "advanced",
      "advanced",
    ]);
  });

  it("treats a child without a Quran level yet as a beginner", () => {
    expect(recitationLevel(undefined)).toBe("beginner");
  });
});
