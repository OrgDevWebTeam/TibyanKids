import { test, expect, type Page } from "@playwright/test";

// The notice of a booked lesson about to start (Figma "Parent Dashboard", 14 · Sessions, "Session
// link notification (pop-up)"): the bell opens by itself with Join, which opens the teacher's
// Google Meet link. Synthetic data: the API answers are mocked, Google Meet is a stub page, and the
// clock is fixed on Thursday 3 December 2026, 17:10 in Amman (UTC+3).

const LAYLA = "c00000000000000000000001";
const TEACHER = "64b000000000000000000001";
const BOOKING = "b00000000000000000000001";
const MEET = "https://meet.google.com/abc-defg-hij";
const NOW = new Date(Date.UTC(2026, 11, 3, 14, 10));

async function mockParent(page: Page, { booked = true, link = true } = {}) {
  const calls: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const { pathname: path } = new URL(request.url());
    const ok = (body: object = {}) => route.fulfill({ json: { status: "success", ...body } });

    if (path === "/api/v1/auth/login") {
      return ok({
        token: "e2e-parent-token",
        user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
        family: { id: "f00000000000000000000001" },
      });
    }
    if (path === "/api/v1/children") {
      return ok({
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
      });
    }
    if (path.startsWith("/api/v1/consents/"))
      return ok({ consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }] });
    if (path === "/api/v1/notifications") {
      return ok({
        unread: booked ? 1 : 0,
        next: null,
        notifications: booked
          ? [
              {
                id: "n1",
                type: "lesson_starting",
                title: {
                  en: "Layla's lesson starts soon. Open it to join.",
                  ar: "درس Layla سيبدأ قريبًا. افتحه للانضمام.",
                },
                childId: LAYLA,
                bookingId: BOOKING,
                read: false,
                createdAt: "2026-12-03T14:05:20.000Z",
              },
            ]
          : [],
      });
    }
    if (path === `/api/v1/children/${LAYLA}/teachers`) {
      return ok({
        bookingMinutes: 30,
        teachers: [{ id: TEACHER, name: "Mariam", timeZone: "Asia/Amman", windows: [], taken: [] }],
      });
    }
    if (path === `/api/v1/children/${LAYLA}/bookings`) {
      return ok({
        familyTimeZone: "Asia/Amman",
        bookings: [
          {
            id: BOOKING,
            teacherId: TEACHER,
            childId: LAYLA,
            weekday: 4,
            start: "17:20",
            end: "17:50",
            minutes: 30,
            timeZone: "Asia/Amman",
            hasMeetingLink: link,
            topic: null,
            nextLesson: {
              date: "2026-12-03",
              startsAt: "2026-12-03T14:20:00.000Z",
              endsAt: "2026-12-03T14:50:00.000Z",
              topic: "Arabic letters",
            },
          },
        ],
      });
    }
    if (path.endsWith("/room") || path.endsWith("/read")) {
      calls.push(`${request.method()} ${path}`);
      return ok({
        room: {
          provider: "google_meet",
          url: MEET,
          opensAt: "2026-12-03T14:05:00.000Z",
          startsAt: "2026-12-03T14:20:00.000Z",
          closesAt: "2026-12-03T14:50:00.000Z",
        },
      });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page
    .context()
    .route("https://meet.google.com/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<title>Meet stub</title>" }),
    );
  return calls;
}

async function signIn(page: Page, locale: "en" | "ar" = "en") {
  await page.clock.setFixedTime(NOW);
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page
    .getByRole("button", { name: locale === "en" ? "Start session" : "ابدأ الجلسة" })
    .click();
  await page.waitForURL(/\/(en|ar)\/dashboard\?child=/);
}

const bellMenu = (page: Page) => page.getByRole("region", { name: /^(Notifications|الإشعارات)$/ });

test("a booked lesson about to start opens the bell, and Join opens its link", async ({ page }) => {
  const calls = await mockParent(page);
  await signIn(page);

  const menu = bellMenu(page);
  await expect(menu).toBeVisible();
  await expect(menu.getByText("Layla’s lesson starts in 10 minutes")).toBeVisible();
  await expect(menu.getByText(/Arabic letters.* with .*Mariam.* · 5:20/)).toContainText(
    "The Google Meet link is ready.",
  );

  const popup = page.waitForEvent("popup");
  await menu.getByRole("button", { name: "Join this session" }).click();
  const meet = await popup;
  await meet.waitForURL(MEET);
  expect(await meet.evaluate(() => window.opener)).toBeNull();
  await expect
    .poll(() => calls)
    .toEqual([
      `POST /api/v1/children/${LAYLA}/bookings/${BOOKING}/room`,
      "PATCH /api/v1/notifications/n1/read",
    ]);

  // Closed, it stays closed; the Notifications page has the same row.
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await page.getByRole("link", { name: "Notifications" }).first().click();
  await expect(
    page.getByRole("main").getByRole("button", { name: "Join this session" }),
  ).toBeEnabled();
});

test("before the teacher adds the link, the bell stays closed and Join is locked", async ({
  page,
}) => {
  await mockParent(page, { link: false });
  await signIn(page, "ar");
  const menu = bellMenu(page);
  await expect(menu).toBeHidden();

  await page.getByRole("button", { name: /^الإشعارات/ }).click();
  await expect(menu.getByText("Layla: الدرس يبدأ بعد 10 دقائق")).toBeVisible();
  await expect(menu.getByText(/لم يُضِف المعلّم رابط Google Meet بعد/)).toBeVisible();
  await expect(menu.getByRole("button", { name: "انضم إلى الجلسة" })).toBeDisabled();
});

test("nothing opens when no lesson is booked", async ({ page }) => {
  await mockParent(page, { booked: false });
  await signIn(page);
  await expect(page.getByRole("button", { name: /^Notifications/ })).toBeVisible();
  await expect(bellMenu(page)).toBeHidden();
});

test("the teacher cancels while the Sessions page is open: the bell and the list say so", async ({
  page,
}) => {
  await mockParent(page, { booked: false });
  let cancelled = false;
  await page.route("**/api/v1/notifications", (route) =>
    route.fulfill({
      json: {
        status: "success",
        unread: cancelled ? 1 : 0,
        next: null,
        notifications: cancelled
          ? [
              {
                id: "n2",
                type: "lesson_cancelled",
                title: {
                  en: "Layla: the teacher cancelled the lesson on Thursday 3 December.",
                  ar: "Layla: ألغى المعلم درس الخميس 3 ديسمبر.",
                },
                childId: LAYLA,
                bookingId: BOOKING,
                read: false,
                createdAt: "2026-12-03T14:11:00.000Z",
              },
            ]
          : [],
      },
    }),
  );
  await page.clock.install({ time: NOW });
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: "Start session" }).click();
  await page.waitForURL(/dashboard\?child=/);
  await page.getByRole("link", { name: "Sessions" }).first().click();
  const card = page.getByRole("main").getByText("Arabic letters");
  await expect(card).toBeVisible();

  cancelled = true;
  await page.route(`**/api/v1/children/${LAYLA}/bookings`, (route) =>
    route.fulfill({ json: { status: "success", familyTimeZone: "Asia/Amman", bookings: [] } }),
  );
  await page.clock.fastForward("01:05");
  await expect(card).toBeHidden();
  await page.getByRole("button", { name: /^Notifications, 1 unread/ }).click();
  await expect(bellMenu(page).getByText("Layla’s lesson was cancelled")).toBeVisible();
  await expect(bellMenu(page).getByText(/The teacher cancelled the lesson on Thu/)).toBeVisible();
});

test("one-to-one opens the teachers, each with About and Book", async ({ page }) => {
  await mockParent(page, { booked: false });
  await signIn(page);
  await page.getByRole("link", { name: "Sessions" }).first().click();
  const links = page.getByRole("main").getByRole("link", { name: "Book a one-to-one session" });
  await expect(links).toHaveCount(2);
  await links.last().click();
  await expect(page).toHaveURL(/\/en\/dashboard\/sessions\/book/);
  await expect(page.getByRole("heading", { name: "Mariam" })).toBeVisible();
  await page.getByRole("button", { name: "About" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Mariam" })).toBeVisible();
});
