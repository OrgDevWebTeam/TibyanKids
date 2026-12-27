import { describe, expect, it } from "vitest";
import { isMp3, uploadFailure } from "./recitation-api";

const failed = (status: number, body?: Record<string, unknown>) =>
  ({ ok: false, error: { kind: "invalid", status, ...(body ? { body } : {}) } }) as const;

describe("uploadFailure", () => {
  it("is null for an upload that worked", () => {
    expect(uploadFailure({ ok: true, data: {} })).toBeNull();
  });

  it("gives the AI's reason, with the words that differ", () => {
    expect(uploadFailure(failed(422, { problem: "WORDS_DIFFER", wordsDiffer: [2, 3] }))).toEqual({
      problem: "WORDS_DIFFER",
      wordsDiffer: [2, 3],
    });
    expect(uploadFailure(failed(422, { problem: "TOO_LONG" }))).toEqual({
      problem: "TOO_LONG",
      wordsDiffer: [],
    });
  });

  it("names a wrong file, a large one, a missing checker, and anything else", () => {
    expect(uploadFailure(failed(415))).toEqual({ problem: "notMp3" });
    expect(uploadFailure(failed(413))).toEqual({ problem: "tooLarge" });
    expect(uploadFailure(failed(503))).toEqual({ problem: "unavailable" });
    expect(uploadFailure(failed(422, { problem: "SOMETHING" }))).toEqual({ problem: "failed" });
  });
});

describe("isMp3", () => {
  it("takes an mp3 by its type or its name", () => {
    expect(isMp3(new File(["x"], "a.mp3", { type: "" }))).toBe(true);
    expect(isMp3(new File(["x"], "a", { type: "audio/mpeg" }))).toBe(true);
    expect(isMp3(new File(["x"], "a.wav", { type: "audio/wav" }))).toBe(false);
  });
});
