import { describe, expect, it } from "vitest";
import {
  type ArabicItem,
  emptyContent,
  needOf,
  refusal,
  renumbered,
  spokenText,
} from "./arabic-items-api";

describe("Arabic items", () => {
  it("reads the text children read: a word, a sentence, or none", () => {
    expect(
      spokenText({ kind: "word", content: { word: "سَمَك", meaning: { ar: "a", en: "b" } } }),
    ).toBe("سَمَك");
    expect(
      spokenText({
        kind: "sentence",
        content: { sentence: "أَكَلْتُ سَمَكًا", gap: 1, wordCode: "W-X", en: "x" },
      }),
    ).toBe("أَكَلْتُ سَمَكًا");
    expect(
      spokenText({ kind: "letterQuestion", content: emptyContent("letterQuestion") }),
    ).toBeNull();
  });

  it("says what an item still needs before children get it", () => {
    const item = (more: Partial<ArabicItem>) =>
      ({
        code: "X",
        content: emptyContent("word"),
        voice: null,
        ready: false,
        ...more,
      }) as ArabicItem;
    const voice = { text: "x", approvedAt: "x" };
    expect(needOf(item({ kind: "letter" }))).toBe("recordings");
    expect(needOf(item({ kind: "word" }))).toBe("voice");
    expect(needOf(item({ kind: "word", voice }))).toBe("other");
    expect(needOf(item({ kind: "letterQuestion" }))).toBe("other");
    expect(needOf(item({ kind: "letter", ready: true }))).toBeNull();
  });

  it("numbers the choices again in order", () => {
    expect(
      renumbered([
        { ar: "x", en: "y" },
        { ar: "z", en: "w" },
      ]).map((c) => c.id),
    ).toEqual(["a", "b"]);
  });

  it("starts a letter question with two empty choices, the first one the answer", () => {
    expect(emptyContent("letterQuestion")).toMatchObject({
      answer: "a",
      choices: [{ id: "a" }, { id: "b" }],
    });
  });

  it("says what the API refused", () => {
    const fail = (body: Record<string, unknown>) =>
      ({ ok: false, error: { kind: "invalid", status: 400, body } }) as const;
    expect(refusal(fail({ message: "W-X: no letter ة" }))).toBe("W-X: no letter ة");
    expect(refusal(fail({ message: "Invalid input", errors: [{ field: "content.word" }] }))).toBe(
      "content.word",
    );
    expect(refusal({ ok: false, error: { kind: "server", status: 500 } })).toBeNull();
  });
});
