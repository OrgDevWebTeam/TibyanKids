import { test, expect, type Page } from "@playwright/test";

// The bell's dropdown on the parent dashboard (tibyan v2 "10 · Notifications"), with synthetic
// data: the API answers are mocked and the clock is fixed on 13 Dec 2026, 09:30 in Amman, so the
// newest four are "10 min ago", "1 h ago", "Yesterday" and "2 Dec"; the fifth waits behind
// "See more". Calls the test does not answer get a 404, which every page shows as an error of its
// own.

test.use({ timezoneId: "Asia/Amman" });

const NOW = new Date("2026-12-13T06:30:00.000Z");

const PARENT = {
  token: "e2e-parent-token",
  user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
  family: { id: "f00000000000000000000001" },
};

const LAYLA = "c00000000000000000000001";

const notice = (id: string, en: string, ar: string, createdAt: string, read: boolean) => ({
  id,
  type: "teacher_message",
  title: { en, ar },
  childId: LAYLA,
  read,
  createdAt,
});

const INBOX = {
  status: "success",
  unread: 2,
  next: null,
  notifications: [
    notice("n1", "Ms. Huda sent a note", "أرسلت أ. هدى ملاحظة", "2026-12-13T06:20:00.000Z", false),
    notice(
      "n2",
      "Lesson moved to Sunday",
      "نُقل الدرس إلى الأحد",
      "2026-12-13T05:25:00.000Z",
      false,
    ),
    notice("n3", "Ms. Huda replied", "ردّت أ. هدى", "2026-12-12T17:00:00.000Z", true),
    notice("n4", "Welcome to Tibyan Kids", "أهلًا في تبيان", "2026-12-02T07:00:00.000Z", true),
    notice(
      "n5",
      "Your first lesson is booked",
      "حُجز درسكم الأول",
      "2026-11-28T07:00:00.000Z",
      true,
    ),
  ],
};

async function mockParent(page: Page) {
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/v1/auth/login") {
      return route.fulfill({ json: { status: "success", ...PARENT } });
    }
    if (path === "/api/v1/children") {
      return route.fulfill({
        json: {
          status: "success",
          children: [
            {
              id: LAYLA,
              name: "Layla",
              gender: "female",
              dateOfBirth: "2019-05-01T00:00:00.000Z",
              ageBand: "6-8",
              status: "active",
              hasPin: true,
            },
          ],
        },
      });
    }
    if (path === `/api/v1/consents/${LAYLA}`) {
      return route.fulfill({
        json: {
          status: "success",
          consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }],
        },
      });
    }
    if (path === "/api/v1/notifications") return route.fulfill({ json: INBOX });
    if (path.endsWith("/read")) return route.fulfill({ json: { status: "success" } });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
}

const START = { en: "Start session", ar: "ابدأ الجلسة" } as const;

/** Signs the synthetic parent in, opens the dashboard and then the bell. */
async function openBell(page: Page, locale: "en" | "ar") {
  await mockParent(page);
  await page.clock.setFixedTime(NOW);
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: START[locale] }).click();
  await page
    .getByRole("link", { name: locale === "en" ? "Parent dashboard" : "لوحة الأهل" })
    .click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/dashboard$`));

  const bell = page.getByRole("button", {
    name: locale === "en" ? /^Notifications/ : /^الإشعارات/,
  });
  await bell.click();
  await expect(bell).toHaveAttribute("aria-expanded", "true");
  const menu = page.getByRole("region", { name: locale === "en" ? "Notifications" : "الإشعارات" });
  await expect(menu).toBeVisible();
  return { bell, menu };
}

test("the bell's dropdown shows the newest notices with their age", async ({ page }) => {
  const { bell, menu } = await openBell(page, "en");

  await expect(menu.getByRole("heading", { name: "Notifications" })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Mark all as read" })).toBeVisible();
  for (const age of ["10 min ago", "1 h ago", "Yesterday", "2 Dec"]) {
    await expect(menu.getByText(age, { exact: true })).toBeVisible();
  }
  await expect(menu.getByRole("listitem")).toHaveCount(4);
  await expect(menu.getByText("Your first lesson is booked")).toHaveCount(0);

  // 420px wide, under the 72px top bar, reaching 16px past the bell.
  const box = await menu.boundingBox();
  const bellBox = await bell.boundingBox();
  const bar = await page.locator("header").first().boundingBox();
  expect(box?.width).toBe(420);
  expect(box?.y).toBeCloseTo((bar?.y ?? 0) + (bar?.height ?? 0), 0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeCloseTo(
    (bellBox?.x ?? 0) + (bellBox?.width ?? 0) + 16,
    0,
  );

  await menu.getByRole("link", { name: "See more" }).click();
  await expect(page).toHaveURL(/\/en\/dashboard\/notifications$/);
  await expect(menu).toBeHidden();
  await expect(page.getByRole("main").getByText("Your first lesson is booked")).toBeVisible();
});

test("the dropdown reads right to left in Arabic", async ({ page }) => {
  const { bell, menu } = await openBell(page, "ar");

  await expect(menu.getByRole("heading", { name: "الإشعارات" })).toBeVisible();
  await expect(menu.getByRole("button", { name: "تعليم الكل كمقروء" })).toBeVisible();
  for (const age of ["قبل 10 دقائق", "قبل ساعة", "أمس", "2 ديسمبر"]) {
    await expect(menu.getByText(age, { exact: true })).toBeVisible();
  }
  await expect(menu.getByRole("link", { name: "عرض المزيد" })).toBeVisible();

  // The mirror of English: 16px past the bell on its left.
  const box = await menu.boundingBox();
  const bellBox = await bell.boundingBox();
  expect(box?.x).toBeCloseTo((bellBox?.x ?? 0) - 16, 0);
});
