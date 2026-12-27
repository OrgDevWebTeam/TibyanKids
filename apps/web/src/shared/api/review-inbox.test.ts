import { afterEach, expect, it, vi } from "vitest";
import { listNotifications, markAllRead, markRead } from "./notifications-api";
afterEach(() => vi.unstubAllGlobals());

it("filters at the server and retains content identifiers and bilingual titles", async () => {
  const notice = {
    id: "n",
    type: "content_review_requested",
    title: { en: "Review", ar: "مراجعة" },
    contentId: "c",
    createdAt: "2026-01-01T10:00:00Z",
    read: false,
  };
  const fetcher = vi
    .fn()
    .mockResolvedValue(Response.json({ notifications: [notice], next: null, unread: 1 }));
  vi.stubGlobal("fetch", fetcher);
  const result = await listNotifications("test", "cursor", false);
  expect(fetcher.mock.calls[0]?.[0]).toContain("/notifications?before=cursor&read=false");
  expect(result.ok && result.data.notifications).toEqual([notice]);
});
it("marks one or the recipient's inbox up to the last displayed id", async () => {
  const fetcher = vi.fn().mockImplementation(() => Promise.resolve(Response.json({ unread: 0 })));
  vi.stubGlobal("fetch", fetcher);
  await markRead("test", "n");
  await markAllRead("test", "newest");
  expect(fetcher.mock.calls[0]?.[0]).toContain("/notifications/n/read");
  expect(fetcher.mock.calls[1]?.[0]).toContain("/notifications/read");
  expect(fetcher.mock.calls[1]?.[1]).toMatchObject({
    method: "PATCH",
    body: JSON.stringify({ lastNotificationId: "newest" }),
  });
});
