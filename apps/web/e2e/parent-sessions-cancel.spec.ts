import { test, expect, type Page } from "@playwright/test";

// Cancelling a one-to-one session (Figma "Parent Dashboard", 14 · Sessions: Cancel session hover,
// pop-up, failed, Session cancelled and Cancel disabled within 24 h; Dev note · Cancel session
// availability). Cancel stops the next lesson only (docs/contracts/lessons.md): the weekly lesson
// goes on from the week after. Synthetic data: the API answers are mocked and the clock is fixed,
// so one lesson is under 24 hours away and one is not.

const LAYLA = "c00000000000000000000001";
const TEACHER = "64b000000000000000000001";
// Thursday 3 December 2026, 17:10 in Amman (UTC+3).
const NOW = new Date(Date.UTC(2026, 11, 3, 14, 10));

/** A weekly lesson whose next lesson is on `date`, `start` (UTC) for 30 minutes. */
const lesson = (
  id: string,
  weekday: number,
  clock: { start: string; end: string },
  next: { date: string; start: string },
  topic: string | null,
) => {
  const startsAt = `${next.date}T${next.start}:00.000Z`;
  const endsAt = new Date(Date.parse(startsAt) + 30 * 60_000).toISOString();
  return {
    id,
    teacherId: TEACHER,
    childId: LAYLA,
    weekday,
    ...clock,
    minutes: 30,
    timeZone: "Asia/Amman",
    topic,
    nextLesson: { date: next.date, startsAt, endsAt, topic },
    topics: [],
    cancelledDates: [],
  };
};
// Today at 18:00, in 50 minutes, left to the teacher; and Saturday at 16:00, two days less 70
// minutes away, with the parent's topic.
const SOON = lesson(
  "b00000000000000000000001",
  4,
  { start: "18:00", end: "18:30" },
  { date: "2026-12-03", start: "15:00" },
  null,
);
const LATER = {
  ...lesson(
    "b00000000000000000000002",
    6,
    { start: "16:00", end: "16:30" },
    { date: "2026-12-05", start: "13:00" },
    "Surah Al-Fil · recitation",
  ),
  subject: "quran",
};
// Saturday's lesson once the 5th is cancelled: the 12th comes next.
const LATER_NEXT = {
  ...LATER,
  nextLesson: {
    ...LATER.nextLesson,
    date: "2026-12-12",
    startsAt: "2026-12-12T13:00:00.000Z",
    endsAt: "2026-12-12T13:30:00.000Z",
  },
  cancelledDates: ["2026-12-05"],
};

/** The parent's API: Layla, her teacher Mariam, two weekly lessons; cancelling fails first. */
async function mockParent(page: Page) {
  const cancels: string[] = [];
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
    if (path === `/api/v1/children/${LAYLA}/teachers`) {
      return ok({
        bookingMinutes: 30,
        teachers: [{ id: TEACHER, name: "Mariam", timeZone: "Asia/Amman", windows: [], taken: [] }],
      });
    }
    if (path === `/api/v1/children/${LAYLA}/bookings`) return ok({ bookings: [SOON, LATER] });
    if (path.endsWith("/cancel") && request.method() === "PATCH") {
      cancels.push(path);
      if (cancels.length === 1) return route.fulfill({ status: 500, json: { message: "No" } });
      return ok({ booking: LATER_NEXT });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return cancels;
}

/** Signs the synthetic parent in and opens Sessions. */
/** `fixed` stops the clock at NOW; a test that runs the clock itself leaves it. */
async function openSessions(page: Page, locale: "en" | "ar" = "en", fixed = true) {
  if (fixed) await page.clock.setFixedTime(NOW);
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page
    .getByRole("button", { name: locale === "en" ? "Start session" : "ابدأ الجلسة" })
    .click();
  // The home names the chosen child in the address first; then the test can move on.
  await page.waitForURL(/\/(en|ar)\/dashboard\?child=/);
  await page.evaluate((path) => {
    history.pushState({}, "", path);
    dispatchEvent(new PopStateEvent("popstate"));
  }, `/${locale}/dashboard/sessions`);
}

test.describe("Cancelling a session", () => {
  test("closes cancelling 24 hours before, asks, retries and marks the card", async ({ page }) => {
    const cancels = await mockParent(page);
    await openSessions(page);

    const cards = page
      .getByRole("region", { name: "Your one-to-one sessions" })
      .getByRole("listitem");
    await expect(cards).toHaveCount(2);
    const soon = cards.nth(0);
    const later = cards.nth(1);
    // The title is the topic, or the teacher's to choose.
    await expect(soon.getByRole("heading", { name: "Teacher will choose" })).toBeVisible();
    await expect(later.getByRole("heading", { name: "Surah Al-Fil · recitation" })).toBeVisible();
    // The subject, once one was chosen.
    await expect(later.getByText("Quran", { exact: true })).toBeVisible();
    await expect(soon.getByText(/^(Quran|Arabic)$/)).toHaveCount(0);
    await expect(soon.getByRole("button", { name: "Cancel session" })).toBeDisabled();
    await expect(soon).toContainText("Cancellation closes 24 hours before the session.");
    await expect(later).toContainText("Free cancellation up to 24 hours before.");

    // Keep session closes the pop-up and cancels nothing.
    await later.getByRole("button", { name: "Cancel session" }).click();
    const dialog = page.getByRole("dialog", { name: "Cancel this session?" });
    await expect(dialog).toContainText("Mariam");
    await expect(dialog).toContainText("Quran · one-to-one");
    await expect(dialog).toContainText("Layla");
    await expect(dialog).toContainText("Sat 5 Dec · 4:00–4:30 PM");
    await expect(dialog).toContainText(
      "Sessions can be cancelled up to 24 hours before they start.",
    );
    await dialog.getByRole("button", { name: "Keep session" }).click();
    await expect(dialog).toBeHidden();
    expect(cancels).toHaveLength(0);

    // The first try fails: the alert, then Try again and Close.
    await later.getByRole("button", { name: "Cancel session" }).click();
    await dialog.getByRole("button", { name: "Cancel session" }).click();
    await expect(dialog.getByRole("alert")).toContainText("We couldn’t cancel this session");
    await expect(dialog.getByRole("button", { name: "Close" })).toBeVisible();
    await dialog.getByRole("button", { name: "Try again" }).click();
    await expect(dialog).toBeHidden();
    expect(cancels).toHaveLength(2);
    // Only Saturday 5 December is cancelled, not the weekly lesson.
    expect(cancels[1]).toBe(
      `/api/v1/children/${LAYLA}/bookings/${LATER.id}/lessons/2026-12-05/cancel`,
    );

    const done = page.getByRole("status").filter({ hasText: "Session cancelled" });
    await expect(done).toContainText("is free again.");
    await expect(done).toContainText("Sat 5 Dec, 4:00 PM");
    await expect(later).toContainText("Cancelled");
    await expect(later.getByRole("link", { name: "Book again" })).toHaveAttribute(
      "href",
      "/en/dashboard/sessions/book",
    );
    await expect(later.getByRole("button", { name: "Cancel session" })).toHaveCount(0);
    // The weekly lesson goes on: Saturday 12 December, which can still be cancelled.
    await expect(cards).toHaveCount(3);
    const next = cards.nth(2);
    await expect(next.getByRole("heading", { name: "Surah Al-Fil · recitation" })).toBeVisible();
    await expect(next.getByRole("button", { name: "Cancel session" })).toBeEnabled();
    await next.getByRole("button", { name: "Cancel session" }).click();
    await expect(dialog).toContainText("Sat 12 Dec · 4:00–4:30 PM");
  });

  test("turns Cancel off right at 24 hours before, without a reload", async ({ page }) => {
    await mockParent(page);
    // Friday 4 December, 12:59:30 UTC: Saturday's lesson starts in 24 hours and 30 seconds.
    await page.clock.install({ time: new Date(Date.UTC(2026, 11, 4, 12, 59, 30)) });
    await openSessions(page, "en", false);

    const later = page
      .getByRole("region", { name: "Your one-to-one sessions" })
      .getByRole("listitem")
      .filter({ hasText: "Surah Al-Fil" });
    const cancel = later.getByRole("button", { name: "Cancel session" });
    await expect(cancel).toBeEnabled();
    await page.clock.runFor(31_000);
    await expect(cancel).toBeDisabled();
    await expect(later).toContainText("Cancellation closes 24 hours before the session.");
  });

  test("reads right to left in Arabic", async ({ page }) => {
    await mockParent(page);
    await openSessions(page, "ar");

    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByText("يُغلق الإلغاء قبل الجلسة بـ24 ساعة.")).toBeVisible();
    await page.getByRole("button", { name: "إلغاء الجلسة" }).nth(1).click();
    const dialog = page.getByRole("dialog", { name: "إلغاء هذه الجلسة؟" });
    await expect(dialog).toContainText("يمكن إلغاء الجلسات حتى 24 ساعة قبل موعد بدئها.");
    await expect(dialog.getByRole("button", { name: "الإبقاء على الجلسة" })).toBeVisible();
  });
});
