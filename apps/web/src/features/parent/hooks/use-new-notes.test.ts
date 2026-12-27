import { describe, expect, it } from "vitest";
import { type PastSession, type SessionNote } from "@/shared/api/past-sessions-api";
import { newNotes } from "./use-new-notes";

const session = (id: string, note: SessionNote | null): PastSession => ({
  id,
  kind: "weekly",
  childId: "c1",
  startsAt: "2026-12-01T14:00:00.000Z",
  endsAt: "2026-12-01T14:30:00.000Z",
  title: null,
  subject: null,
  note,
});
const note = (id: string, createdAt: string, more: Partial<SessionNote> = {}): SessionNote => ({
  id,
  text: "Well read",
  createdAt,
  reply: null,
  readAt: null,
  ...more,
});

describe("newNotes", () => {
  it("keeps the notes neither seen nor answered, the newest note first", () => {
    const at = "2026-12-02T10:00:00.000Z";
    const sessions = [
      session("none", null),
      session("old", note("n1", "2026-12-01T15:00:00.000Z")),
      session("seen", note("n2", at, { readAt: at })),
      session("answered", note("n3", at, { reply: { text: "Thanks", createdAt: at } })),
      // An API that does not say yet whether a note was seen
      session("unknown", { ...note("n4", at), readAt: undefined }),
      session("newest", note("n5", "2026-12-03T10:00:00.000Z")),
    ];
    const found = newNotes({ sessions, familyTimeZone: "Asia/Amman" });
    expect(found.map((item) => item.note.id)).toEqual(["n5", "n1"]);
  });
});
