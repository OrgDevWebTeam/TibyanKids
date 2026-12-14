import { describe, expect, it } from "vitest";
import { latestFromTeacher, replyTo, type TeacherMessage } from "./messages-api";

const message = (id: string, from: TeacherMessage["from"], createdAt: string): TeacherMessage => ({
  id,
  from,
  text: id,
  hasVoice: false,
  readAt: null,
  createdAt,
});

describe("replyTo", () => {
  const note = message("note", "teacher", "2026-12-14T07:00:00.000Z");

  it("is the parent's first message after the teacher's", () => {
    // Newest first, as the API sends them.
    const messages = [
      message("second", "parent", "2026-12-14T09:00:00.000Z"),
      message("first", "parent", "2026-12-14T08:00:00.000Z"),
      note,
      message("older", "parent", "2026-12-13T08:00:00.000Z"),
    ];
    expect(replyTo(messages, note)?.id).toBe("first");
  });

  it("is null before the parent replies", () => {
    const messages = [note, message("older", "parent", "2026-12-13T08:00:00.000Z")];
    expect(replyTo(messages, note)).toBeNull();
  });
});

describe("latestFromTeacher", () => {
  it("picks the newest teacher message of all the conversations", () => {
    const a = { message: message("a", "teacher", "2026-12-13T07:00:00.000Z") };
    const b = { message: message("b", "teacher", "2026-12-14T07:00:00.000Z") };
    expect(latestFromTeacher([a, b])).toBe(b);
    expect(latestFromTeacher([])).toBeNull();
  });
});
