import { describe, expect, it } from "vitest";
import { toNotification } from "./notifications-api";

describe("toNotification", () => {
  it("keeps the task of a finished task's notice, and drops the empty fields", () => {
    const notice = toNotification({
      id: "n1",
      type: "task_done",
      title: { en: "Layla finished a task", ar: "أنهت Layla مهمة" },
      details: { en: "Shared a snack — tap to say how it went.", ar: "شاركت — المسوا." },
      childId: "c1",
      assignmentId: "a1",
      noteId: null,
      subject: null,
      read: false,
      createdAt: "2026-12-17T05:15:00.000Z",
    });
    expect(notice.assignmentId).toBe("a1");
    expect(notice.childId).toBe("c1");
    expect("noteId" in notice).toBe(false);
    expect("subject" in notice).toBe(false);
  });
});
