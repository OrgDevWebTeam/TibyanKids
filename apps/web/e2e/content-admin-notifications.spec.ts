import { test, expect, type Page } from "@playwright/test";

// The content admin's Notifications (tibyan v2, "content admin" · Notifications, 217-166464), with
// synthetic data: the API answers are mocked. Calls the test does not answer get a 404.

const CONTENT_ADMIN = {
  token: "e2e-content-admin-token",
  user: { id: "e2e-content-0001", role: "content_admin", name: "Huda" },
};

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const NOTICES = [
  {
    id: "000000000000000000000003",
    type: "content_rejected",
    title: { en: "“Honesty challenge” was rejected", ar: "رُفض «تحدي الصدق»" },
    details: { en: "Edit it, then resend it to review.", ar: "عدّله ثم أعد إرساله للمراجعة." },
    note: "The question gives the answer away.",
    contentId: "c-honesty",
    read: false,
    createdAt: minutesAgo(10),
  },
  {
    id: "000000000000000000000002",
    type: "content_approved",
    title: { en: "“Wudu step by step” was approved", ar: "تم اعتماد «الوضوء خطوة بخطوة»" },
    details: {
      en: "The Review Admin approved it. See it in In review, under Approved.",
      ar: "اعتمده مسؤول المراجعة. تجده في قيد المراجعة ضمن المعتمد.",
    },
    contentId: "c-wudu",
    read: false,
    createdAt: minutesAgo(60),
  },
  {
    id: "000000000000000000000001",
    type: "content_published",
    title: { en: "“Kindness at home” is live", ar: "«اللطف في البيت» منشور الآن" },
    details: {
      en: "Children can now see it on the Manners planet.",
      ar: "يمكن للأطفال الآن رؤيته على كوكب الأخلاق.",
    },
    contentId: "c-kindness",
    read: true,
    createdAt: minutesAgo(60 * 24 * 20),
  },
];

/** Signs the synthetic content admin in, with an inbox that marks notices read as asked. */
async function signIn(page: Page) {
  const notices = NOTICES.map((notice) => ({ ...notice }));
  const calls: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();
    if (path === "/api/v1/auth/login") {
      return route.fulfill({ json: { status: "success", ...CONTENT_ADMIN } });
    }
    const unread = () => notices.filter((n) => !n.read).length;
    if (path === "/api/v1/notifications" && method === "GET") {
      const only = url.searchParams.get("read") === "false";
      return route.fulfill({
        json: {
          status: "success",
          unread: unread(),
          total: notices.length,
          next: null,
          notifications: notices.filter((n) => !only || !n.read),
        },
      });
    }
    if (path === "/api/v1/notifications/read" && method === "PATCH") {
      calls.push("read-all");
      for (const n of notices) n.read = true;
      return route.fulfill({ json: { status: "success", read: 2, unread: 0 } });
    }
    if (path.startsWith("/api/v1/notifications/") && path.endsWith("/read")) {
      calls.push(path);
      const found = notices.find((n) => path.includes(n.id));
      if (found) found.read = true;
      return route.fulfill({ json: { status: "success" } });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-content");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/content$/);
  return calls;
}

async function openNotifications(page: Page) {
  const nav = page.getByRole("navigation", { name: "Content pages" }).first();
  await nav.getByRole("link", { name: "Notifications" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/notifications$/);
  await expect(page.getByRole("heading", { name: "Notifications", exact: true })).toBeVisible();
}

test("lists the notices with Ola's lines, and counts All and Unread", async ({ page }) => {
  await signIn(page);
  await openNotifications(page);

  await expect(
    page.getByText("Updates on your content, its reviews and reports about it."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "All · 3" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: "Unread · 2" })).toBeVisible();
  await expect(
    page.getByText("The question gives the answer away. Edit it, then resend it to review."),
  ).toBeVisible();
  await expect(page.getByText("Children can now see it on the Manners planet.")).toBeVisible();
  await expect(page.getByText("10 min ago")).toBeVisible();

  // Unread only
  await page.getByRole("button", { name: "Unread · 2" }).click();
  await expect(page.getByText("“Kindness at home” is live")).toHaveCount(0);
  await expect(page.getByText("“Wudu step by step” was approved")).toBeVisible();
});

test("marks everything read", async ({ page }) => {
  const calls = await signIn(page);
  await openNotifications(page);

  await expect(page.getByRole("button", { name: "Notifications, 2 unread" })).toBeVisible();
  await page.getByRole("button", { name: "Mark all as read" }).click();
  // The bell's dot goes too
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Unread · 0" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Mark all as read" })).toHaveCount(0);
  expect(calls).toContain("read-all");
});

test("opens an approved notice in In review, under Approved, and marks it read", async ({
  page,
}) => {
  const calls = await signIn(page);
  await openNotifications(page);

  await page.getByRole("button", { name: /“Wudu step by step” was approved, unread/ }).click();
  await expect(page).toHaveURL(/\/en\/admin\/in-review\?tab=approved$/);
  expect(calls).toContain("/api/v1/notifications/000000000000000000000002/read");
});

test("shows the page in Arabic", async ({ page }) => {
  await signIn(page);
  await page.goto("/ar/admin/notifications");
  await expect(page.getByRole("heading", { name: "الإشعارات", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "الكل · 3" })).toBeVisible();
  await expect(page.getByText("تعليم الكل كمقروء")).toBeVisible();
  await expect(page.getByText("رُفض «تحدي الصدق»")).toBeVisible();
});
