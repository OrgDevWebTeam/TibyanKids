import { beforeEach, describe, expect, it, vi } from "vitest";
import { countStatuses, markReplyRead, noteStatus } from "./lesson-notes";
import { type LessonNote } from "./teacher-api";

const note = (id: string, reply = false): LessonNote => ({
  id,
  text: "Great focus today.",
  createdAt: "2026-12-02T15:00:00.000Z",
  reply: reply ? { text: "Thank you!", createdAt: "2026-12-02T16:00:00.000Z" } : null,
});

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
});

describe("a past lesson's note", () => {
  it("is a new reply until the teacher opens it", () => {
    const replied = note("n1", true);
    expect(noteStatus({ note: replied })).toBe("reply");
    markReplyRead(replied);
    expect(noteStatus({ note: replied })).toBe("sent");
  });

  it("counts each lesson once", () => {
    const lessons = [{ note: note("n1", true) }, { note: note("n2") }, { note: null }];
    expect(countStatuses(lessons)).toEqual({ reply: 1, sent: 1, none: 1 });
  });
});
