import { describe, expect, it } from "vitest";
import { recitationLevel, toRecitation, toRecitationCheck } from "./quran-api";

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

  it("keeps the surah's XP when an unclear recording completed it", () => {
    const check = toRecitationCheck({
      ok: true,
      data: { status: "record_again", reason: "too_quiet", reward: { xp: 20 } },
    });
    expect(check).toEqual({
      ok: true,
      data: { kind: "record-again", reason: "too_quiet", xp: 20 },
    });
  });

  it("keeps the session that counted an unclear recording", () => {
    const session = {
      id: "s1",
      surah: 112,
      ayatInSurah: 4,
      status: "active" as const,
      currentAyah: 2,
      forTeacher: [1],
      teacherReview: false,
      tries: [],
      unclearTries: [{ ayah: 1, reason: "too_quiet", at: "2026-12-15T10:00:00Z" }],
    };
    const check = toRecitationCheck({
      ok: false,
      error: {
        kind: "invalid",
        status: 422,
        body: { status: "record_again", reason: "DECODE_FAILED", session },
      },
    });
    expect(check).toEqual({
      ok: true,
      data: {
        kind: "record-again",
        reason: "DECODE_FAILED",
        // Without a plan, the session is the whole surah
        session: { ...session, firstAyah: 1, lastAyah: 4, unclearTries: [{ ayah: 1 }] },
      },
    });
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

describe("toRecitation", () => {
  const words = [{ position: 1, text: "قُلْ", startMs: 0, endMs: 400 }];

  it("keeps the audio's address and each word's timing", () => {
    expect(toRecitation({ audioUrl: "/api/v1/quran/ayat/112/1/audio", words })).toEqual({
      url: "/api/v1/quran/ayat/112/1/audio",
      words: [{ startMs: 0, endMs: 400 }],
    });
  });

  it("is null while the API serves no audio", () => {
    expect(toRecitation({ audioUrl: null, words })).toBeNull();
  });
});
