import { test, expect, type Page } from "@playwright/test";

// The teacher's notifications (Figma "Teacher dashboard", 9 · Notifications): the inbox under
// Today and Earlier, "Mark all as read", and the empty page. Synthetic data: the API answers are
// mocked, and calls the test does not answer get a 404.

const LAYLA = { id: "c00000000000000000000001", name: "Layla", nickname: null };
const minutesAgo = (n: number) => new Date(Date.now() - n * 60000).toISOString();

function notices() {
  return [
    {
      id: "6b0000000000000000000006",
      type: "lesson_starting",
      title: { en: "Your lesson with Layla starts soon.", ar: "درسك مع ليلى يبدأ قريبًا." },
      childId: LAYLA.id,
      read: false,
      createdAt: new Date().toISOString(),
    },
    {
      id: "6b0000000000000000000005",
      type: "recitation_to_review",
      title: { en: "Layla has a new recitation to review.", ar: "لدى ليلى تلاوة جديدة." },
      childId: LAYLA.id,
      read: false,
      createdAt: minutesAgo(1),
    },
    {
      id: "6b0000000000000000000004",
      type: "lesson_cancelled",
      title: { en: "Sara: the parent cancelled the lesson.", ar: "سارة: أُلغي الدرس." },
      childId: "c00000000000000000000002",
      read: true,
      createdAt: "2026-12-01T09:00:00.000Z",
    },
  ];
}

async function mockTeacher(page: Page, items: ReturnType<typeof notices>) {
  const marked: unknown[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const ok = (body: object = {}) => route.fulfill({ json: { status: "success", ...body } });

    if (url.pathname === "/api/v1/auth/login") {
      return ok({
        token: "e2e-teacher-token",
        user: { id: "64b000000000000000000001", role: "teacher", name: "Mariam Saleh" },
      });
    }
    if (url.pathname === "/api/v1/teacher/children") return ok({ children: [LAYLA] });
    if (url.pathname === "/api/v1/notifications") {
      return ok({
        unread: items.filter((item) => !item.read).length,
        notifications: items,
        next: null,
      });
    }
    if (url.pathname === "/api/v1/notifications/read" && request.method() === "PATCH") {
      marked.push(request.postDataJSON());
      for (const item of items) item.read = true;
      return ok({ read: 2, unread: 0 });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return marked;
}

async function signIn(page: Page) {
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-teacher");
  await page.getByRole("button", { name: "Start session" }).click();
  await page.waitForURL(/\/en\/teacher\//);
}

test.describe("Teacher's notifications", () => {
  test("lists the notices and marks them all read", async ({ page }) => {
    const marked = await mockTeacher(page, notices());
    await signIn(page);
    await page.getByRole("link", { name: "Notifications" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "Notifications" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Earlier" })).toBeVisible();
    await expect(page.getByText("Your session with Layla starts soon")).toBeVisible();
    await expect(page.getByRole("link", { name: "Join session" })).toBeVisible();
    await expect(page.getByText("New recording to review")).toBeVisible();
    await expect(page.getByText("Layla has a new recitation to review.")).toBeVisible();
    await expect(page.getByText("Booking cancelled")).toBeVisible();

    await page.getByRole("button", { name: "Mark all as read" }).click();
    await expect(page.getByRole("button", { name: "Mark all as read" })).toHaveCount(0);
    expect(marked).toEqual([{ lastNotificationId: "6b0000000000000000000006" }]);
  });

  test("shows the empty page", async ({ page }) => {
    await mockTeacher(page, []);
    await signIn(page);
    await page.goto("/en/teacher/notifications");

    await expect(page.getByRole("heading", { name: "No notifications yet" })).toBeVisible();
    await expect(
      page.getByText("New bookings, parent replies and recordings to review will show here."),
    ).toBeVisible();
  });
});
