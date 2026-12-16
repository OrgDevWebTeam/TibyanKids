import { test, expect, type Page } from "@playwright/test";

// The teacher's past sessions and cancelling a lesson (FE-08, Figma "tibyan v2": 3 · Reserved
// sessions · Past; 2 · Availability · Booked hour warning; 2b · the booked session sheet), on
// Mousa's contract (GET /teacher/lessons/past, PATCH /teacher/bookings/:id/cancel,
// PUT /teacher/bookings/:id/meeting-link). Synthetic data: the API answers are mocked, the clock is
// fixed, and calls the test does not answer get a 404.

const TEACHER = "64b000000000000000000001";
// Thursday 3 December 2026, 17:10 in Amman (UTC+3).
const NOW = new Date(Date.UTC(2026, 11, 3, 14, 10));
const LAYLA = { id: "c00000000000000000000001", name: "Layla", nickname: null };
const YUSUF = { id: "c00000000000000000000002", name: "Yusuf", nickname: null };

// Layla's weekly lesson, Saturdays 16:00–16:30, in the teacher's Saturday 16:00–17:00 hour.
const SATURDAY = {
  id: "b00000000000000000000001",
  teacherId: TEACHER,
  childId: LAYLA.id,
  weekday: 6,
  start: "16:00",
  end: "16:30",
  minutes: 30,
  timeZone: "Asia/Amman",
  child: LAYLA,
  meetingUrl: null,
};
const MEET = "https://meet.google.com/abc-defg-hij";

const past = (bookingId: string, date: string, start: string, end: string, child: object) => ({
  bookingId,
  date,
  start,
  end,
  startsAt: `${date}T00:00:00.000Z`,
  endsAt: `${date}T00:30:00.000Z`,
  child,
  joined: { teacher: true, child: true },
});
const PAST = [
  past("b00000000000000000000002", "2026-12-02", "17:00", "17:30", LAYLA),
  past("b00000000000000000000003", "2026-11-28", "16:00", "16:30", YUSUF),
];

/** The teacher's API: their hours, their lessons and past lessons; cancelling fails first. */
async function mockTeacher(page: Page, pastLessons: object[] = PAST) {
  const cancels: string[] = [];
  const links: unknown[] = [];
  let bookings = [SATURDAY];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const { pathname: path } = new URL(request.url());
    const ok = (body: object = {}) => route.fulfill({ json: { status: "success", ...body } });

    if (path === "/api/v1/auth/login") {
      return ok({
        token: "e2e-teacher-token",
        user: { id: TEACHER, role: "teacher", name: "Mariam" },
      });
    }
    if (path === "/api/v1/teacher/availability") {
      return ok({
        timeZone: "Asia/Amman",
        windows: [{ weekday: 6, start: "16:00", end: "17:00" }],
      });
    }
    if (path === "/api/v1/teacher/bookings") return ok({ bookings });
    if (path === "/api/v1/teacher/lessons/past") {
      return ok({ from: "2026-11-05", to: "2026-12-03", lessons: pastLessons });
    }
    if (path === `/api/v1/teacher/bookings/${SATURDAY.id}/cancel` && request.method() === "PATCH") {
      cancels.push(path);
      if (cancels.length === 1) return route.fulfill({ status: 500, json: { message: "No" } });
      bookings = [];
      return ok({ booking: { ...SATURDAY, status: "cancelled" } });
    }
    if (path === `/api/v1/teacher/bookings/${SATURDAY.id}/meeting-link`) {
      const body: unknown = request.postDataJSON();
      links.push(body);
      return ok({ booking: { ...SATURDAY, meetingUrl: MEET } });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return Object.assign(cancels, { links });
}

/** Signs the synthetic teacher in, then opens a page from the sidebar. */
async function openPage(page: Page, link: string, locale: "en" | "ar" = "en") {
  await page.clock.setFixedTime(NOW);
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-teacher");
  await page
    .getByRole("button", { name: locale === "en" ? "Start session" : "ابدأ الجلسة" })
    .click();
  await page.waitForURL(/\/(en|ar)\/teacher\//);
  await page
    .getByRole("navigation", { name: locale === "en" ? "Teacher pages" : "صفحات المعلّم" })
    .first()
    .getByRole("link", { name: link })
    .click();
}

test.describe("Teacher's past sessions", () => {
  test("lists the past lessons by day, newest first", async ({ page }) => {
    await mockTeacher(page);
    await openPage(page, "Reserved sessions");
    await page.getByRole("link", { name: "Past" }).click();
    await page.waitForURL(/\/teacher\/sessions\/past$/);

    await expect(page.getByText("Past", { exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("link", { name: "Upcoming · 1" })).toBeVisible();
    const yesterday = page.getByRole("region", { name: "Yesterday · Wed 2 Dec" });
    await expect(yesterday).toContainText("1 session");
    await expect(yesterday.getByRole("listitem")).toContainText("Layla");
    await expect(yesterday.getByRole("listitem")).toContainText("Wed 2 Dec · 5:00 – 5:30 PM");
    const saturday = page.getByRole("region", { name: "Sat 28 Nov" });
    await expect(saturday.getByRole("listitem")).toContainText("Yusuf");

    await page.getByRole("link", { name: "Upcoming · 1" }).click();
    await page.waitForURL(/\/teacher\/sessions$/);
  });

  test("says so when there is none yet, in Arabic too", async ({ page }) => {
    await mockTeacher(page, []);
    await openPage(page, "الجلسات المحجوزة", "ar");
    await page.getByRole("link", { name: "السابقة" }).click();

    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByText("لا توجد جلسات سابقة بعد")).toBeVisible();
  });
});

test.describe("Teacher's booked session", () => {
  test("a booked hour opens its sheet: a Google Meet link, then Cancel session", async ({
    page,
  }) => {
    const cancels = await mockTeacher(page);
    await openPage(page, "Availability");

    await page.getByRole("button", { name: /booked$/ }).click();
    const sheet = page.getByRole("dialog", { name: "Booked session" });
    await expect(sheet).toContainText("Layla");

    // Only a Google Meet link is taken; "meet.google.com/…" without https:// is fine.
    const link = sheet.getByRole("textbox", { name: "Google Meet link" });
    await link.fill("zoom.us/j/84512036");
    await sheet.getByRole("button", { name: "Save link" }).click();
    await expect(sheet).toContainText("Use a link that starts with meet.google.com");
    expect(cancels.links).toHaveLength(0);
    await link.fill("meet.google.com/abc-defg-hij");
    await sheet.getByRole("button", { name: "Save link" }).click();
    await expect(sheet).toBeHidden();
    expect(cancels.links).toEqual([{ url: MEET }]);
    await expect(page.getByText("Google Meet link saved")).toBeVisible();

    // The hour shows the meeting code; opened again, the sheet edits the link.
    const withLink = page.getByRole("button", { name: /Google Meet link abc-defg-hij$/ });
    await withLink.click();
    await expect(sheet.getByRole("textbox", { name: "Google Meet link" })).toHaveValue(
      "meet.google.com/abc-defg-hij",
    );
    await expect(sheet.getByRole("button", { name: "Save changes" })).toBeVisible();

    // Cancel session asks first; the first try fails, the second cancels the lesson.
    await sheet.getByRole("button", { name: "Cancel session" }).click();
    const confirm = page.getByRole("dialog", { name: "Cancel this session?" });
    await confirm.getByRole("button", { name: "Keep session" }).click();
    await expect(confirm).toBeHidden();
    expect(cancels).toHaveLength(0);

    await withLink.click();
    await sheet.getByRole("button", { name: "Cancel session" }).click();
    await confirm.getByRole("button", { name: "Cancel session" }).click();
    await expect(confirm).toContainText("We couldn’t cancel this session.");
    await confirm.getByRole("button", { name: "Cancel session" }).click();
    await expect(confirm).toBeHidden();
    expect(cancels).toHaveLength(2);
    await expect(page.getByRole("status").filter({ hasText: "Session cancelled" })).toContainText(
      /We told .*Layla.*’s parent\./,
    );

    // The hour stays available, without the lesson.
    await expect(page.getByRole("button", { name: /booked/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Sat 5 Dec, 4:00 PM" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("usual hours that leave out a booked hour ask first", async ({ page }) => {
    const cancels = await mockTeacher(page);
    await openPage(page, "Availability");

    // Read from the saved hours: Saturday, 4 to 5 PM.
    await expect(page.getByText("4:00 PM – 5:00 PM")).toBeVisible();
    await page.getByRole("button", { name: "Edit hours" }).click();
    await page.getByLabel("From").selectOption({ label: "9:00 AM" });
    await page.getByLabel("To").selectOption({ label: "12:00 PM" });
    await page.getByRole("button", { name: "Apply to selected days" }).click();

    const dialog = page.getByRole("dialog", { name: "Remove a booked hour?" });
    await expect(dialog).toContainText("Layla");
    await dialog.getByRole("button", { name: "Keep this hour" }).click();
    await expect(dialog).toBeHidden();
    expect(cancels).toHaveLength(0);

    // Saturday morning is on, and the lesson's hour is still booked.
    await expect(page.getByRole("button", { name: "Sat 5 Dec, 9:00 AM" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("button", { name: /booked$/ })).toHaveCount(1);
    await expect(page.getByText("3 changes not saved yet.")).toBeVisible();
  });
});

test("a notice about a session opens Reserved sessions", async ({ page }) => {
  await mockTeacher(page);
  await page.route("**/api/v1/notifications", (route) =>
    route.fulfill({
      json: {
        status: "success",
        unread: 1,
        next: null,
        notifications: [
          {
            id: "n1",
            type: "lesson_booked",
            title: {
              en: "Layla: a parent booked a weekly lesson.",
              ar: "Layla: حجز ولي الأمر درسًا.",
            },
            childId: LAYLA.id,
            bookingId: SATURDAY.id,
            read: false,
            createdAt: "2026-12-03T14:00:00.000Z",
          },
        ],
      },
    }),
  );
  await openPage(page, "Availability");
  await page.waitForURL(/\/teacher\/availability$/);
  await page.getByRole("button", { name: /^Notifications, 1 unread/ }).click();
  await page.getByRole("button", { name: /a parent booked a weekly lesson/ }).click();
  await page.waitForURL(/\/teacher\/sessions$/);
});
