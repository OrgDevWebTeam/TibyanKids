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

const notice = (
  id: string,
  type: string,
  en: string,
  ar: string,
  createdAt: string,
  read: boolean,
) => ({ id, type, title: { en, ar }, childId: LAYLA, read, createdAt });

const INBOX = {
  status: "success",
  unread: 2,
  next: null,
  notifications: [
    notice(
      "n1",
      "lesson_cancelled",
      "Layla: the teacher cancelled a weekly lesson.",
      "Layla: ألغى المعلم درسًا أسبوعيًا.",
      "2026-12-13T06:20:00.000Z",
      false,
    ),
    notice(
      "n2",
      "quran_session_incomplete",
      "Layla: thank you for the effort today!",
      "Layla: شكرًا على جهدك اليوم!",
      "2026-12-13T05:25:00.000Z",
      false,
    ),
    notice(
      "n3",
      "daily_summary",
      "Layla's day: 2026-12-11",
      "يوم Layla: 2026-12-11",
      "2026-12-12T17:00:00.000Z",
      true,
    ),
    notice(
      "n4",
      "teacher_message",
      "New message from Layla's teacher",
      "رسالة جديدة من معلم Layla",
      "2026-12-02T07:00:00.000Z",
      true,
    ),
    notice(
      "n5",
      "lesson_starting",
      "Layla's lesson starts soon. Open it to join.",
      "درس Layla سيبدأ قريبًا. افتحه للانضمام.",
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
  // A parent lands on the dashboard: there is no profile picker.
  await expect(page).toHaveURL(new RegExp(`/${locale}/dashboard\\?child=${LAYLA}$`));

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
  await expect(menu.getByText("Layla’s lesson starts soon")).toHaveCount(0);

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
  await expect(page).toHaveURL(new RegExp(`/en/dashboard/notifications\\?child=${LAYLA}$`));
  await expect(menu).toBeHidden();
  await expect(page.getByRole("main").getByText("Layla’s lesson starts soon")).toBeVisible();
});

test("the dropdown reads right to left in Arabic", async ({ page }) => {
  const { bell, menu } = await openBell(page, "ar");

  await expect(menu.getByRole("heading", { name: "الإشعارات" })).toBeVisible();
  await expect(menu.getByRole("button", { name: "تحديد الكل كمقروء" })).toBeVisible();
  for (const age of ["قبل 10 دقائق", "قبل ساعة", "أمس", "2 ديسمبر"]) {
    await expect(menu.getByText(age, { exact: true })).toBeVisible();
  }
  await expect(menu.getByRole("link", { name: "عرض المزيد" })).toBeVisible();
  // The child's name is in Latin letters here, and the title still reads right to left.
  const title = menu.getByText("Layla: أُلغي الدرس", { exact: true });
  await expect(title).toHaveCSS("direction", "rtl");

  // The mirror of English: 16px past the bell on its left.
  const box = await menu.boundingBox();
  const bellBox = await bell.boundingBox();
  expect(box?.x).toBeCloseTo((bellBox?.x ?? 0) - 16, 0);
});

test("a notice says what happened after the child's name, and opens its page", async ({ page }) => {
  const { menu } = await openBell(page, "en");

  const cancelled = menu.getByRole("button", { name: "Layla’s lesson was cancelled, unread" });
  await expect(cancelled).toContainText("The teacher cancelled a weekly lesson.");
  await expect(menu.getByText("What your child did on 11 Dec.")).toBeVisible();

  await cancelled.click();
  await expect(page).toHaveURL(new RegExp(`/en/dashboard/sessions\\?child=${LAYLA}$`));
  await expect(menu).toBeHidden();
});

/** Answers "Mark all as read" and keeps what was sent. */
async function mockReadAll(page: Page) {
  const sent: unknown[] = [];
  await page.route("**/api/v1/notifications/read", (route) => {
    expect(route.request().method()).toBe("PATCH");
    sent.push(route.request().postDataJSON());
    return route.fulfill({ json: { status: "success", read: 2, unread: 0 } });
  });
  await page.route("**/api/v1/notifications", (route) => {
    if (sent.length === 0) return route.fulfill({ json: INBOX });
    const notifications = INBOX.notifications.map((item) => ({ ...item, read: true }));
    return route.fulfill({ json: { ...INBOX, unread: 0, notifications } });
  });
  return sent;
}

test("the dropdown marks all as read in one call", async ({ page }) => {
  const { bell, menu } = await openBell(page, "en");
  const sent = await mockReadAll(page);

  await menu.getByRole("button", { name: "Mark all as read" }).click();
  await expect(menu.getByRole("button", { name: /, unread$/ })).toHaveCount(0);
  await expect(menu.getByRole("button", { name: "Mark all as read" })).toHaveCount(0);
  await expect(menu.getByRole("listitem")).toHaveCount(4);
  await expect(bell).toBeVisible();
  expect(sent).toEqual([{ lastNotificationId: "n1" }]);
});

test("the Notifications page marks all as read in one call", async ({ page }) => {
  const { menu } = await openBell(page, "en");
  const sent = await mockReadAll(page);
  await menu.getByRole("link", { name: "See more" }).click();

  const main = page.getByRole("main");
  await expect(main.getByText("What your child did on 11 Dec.")).toBeVisible();
  await main.getByRole("button", { name: "Mark all as read" }).click();
  await expect(main.getByRole("button", { name: /, unread$/ })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Mark all as read" })).toHaveCount(0);
  expect(sent).toEqual([{ lastNotificationId: "n1" }]);
});

test("a teacher's note has its own notice, which opens it on Past sessions", async ({ page }) => {
  const { menu } = await openBell(page, "en");
  const note = {
    ...notice(
      "n9",
      "session_note",
      "Layla: new note from Mariam",
      "Layla: ملاحظة جديدة من Mariam",
      "2026-12-13T06:00:00.000Z",
      false,
    ),
    noteId: "s9",
    subject: "quran",
    details: {
      en: "On the Short words session · reply there if you like.",
      ar: "على جلسة Short words · الرد اختياري ويمكنك كتابته على الجلسة.",
    },
  };
  await page.route("**/api/v1/notifications", (route) =>
    route.fulfill({
      json: { ...INBOX, notifications: [note, ...INBOX.notifications.slice(2)] },
    }),
  );
  await page.route(`**/api/v1/children/${LAYLA}/sessions/past**`, (route) =>
    route.fulfill({
      json: {
        status: "success",
        familyTimeZone: "Asia/Amman",
        sessions: [
          {
            kind: "weekly",
            bookingId: "b1",
            date: "2026-12-12",
            startsAt: "2026-12-12T14:00:00.000Z",
            endsAt: "2026-12-12T14:30:00.000Z",
            title: "Short words",
            subject: "quran",
            joined: { teacher: true, child: true },
            note: {
              id: "s9",
              text: "Layla reads short words smoothly now.",
              createdAt: "2026-12-13T06:00:00.000Z",
              reply: null,
              readAt: null,
            },
            teacher: { id: "t1", name: "Mariam" },
          },
        ],
      },
    }),
  );
  await menu.getByRole("link", { name: "See more" }).click();

  const main = page.getByRole("main");
  const row = main.getByRole("button", { name: "Layla: new note from Mariam, unread" });
  await expect(row).toContainText("On the Short words session · reply there if you like.");
  // Earlier days: yesterday, then the date for one older than a week.
  await expect(main.getByText("Yesterday", { exact: true })).toBeVisible();
  await expect(main.getByText("2 Dec", { exact: true })).toBeVisible();

  await row.click();
  await expect(page).toHaveURL(new RegExp(`/en/dashboard/sessions/past\\?child=${LAYLA}$`));
  await expect(main.getByText("Layla reads short words smoothly now.")).toBeVisible();
  await expect(main.getByRole("listitem").filter({ hasText: "Short words" })).toBeFocused();
});
