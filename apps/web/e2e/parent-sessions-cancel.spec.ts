import { test, expect, type Page } from "@playwright/test";

// Cancelling a one-to-one session (Figma "Parent Dashboard", 14 · Sessions: Cancel session hover,
// pop-up, failed, Session cancelled and Cancel disabled within 24 h). Synthetic data: the API
// answers are mocked and the clock is fixed, so one lesson is under 24 hours away and one is not.

const LAYLA = "c00000000000000000000001";
const TEACHER = "64b000000000000000000001";
// Thursday 3 December 2026, 17:10 in Amman (UTC+3).
const NOW = new Date(Date.UTC(2026, 11, 3, 14, 10));

const lesson = (id: string, weekday: number, start: string, end: string) => ({
  id,
  teacherId: TEACHER,
  childId: LAYLA,
  weekday,
  start,
  end,
  minutes: 30,
  timeZone: "Asia/Amman",
});
// Today at 18:00, in 50 minutes; and Saturday at 16:00, two days less 70 minutes away.
const SOON = lesson("b00000000000000000000001", 4, "18:00", "18:30");
const LATER = lesson("b00000000000000000000002", 6, "16:00", "16:30");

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
      return ok({ booking: LATER });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return cancels;
}

/** Signs the synthetic parent in and opens Sessions. */
async function openSessions(page: Page, locale: "en" | "ar" = "en") {
  await page.clock.setFixedTime(NOW);
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page
    .getByRole("button", { name: locale === "en" ? "Start session" : "ابدأ الجلسة" })
    .click();
  await page.waitForURL(/\/(en|ar)\/(dashboard|profiles)/);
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
    await expect(soon.getByRole("button", { name: "Cancel session" })).toBeDisabled();
    await expect(soon).toContainText("Cancellation closes 24 hours before the session.");
    await expect(later).toContainText("Free cancellation up to 24 hours before.");

    // Keep session closes the pop-up and cancels nothing.
    await later.getByRole("button", { name: "Cancel session" }).click();
    const dialog = page.getByRole("dialog", { name: "Cancel this session?" });
    await expect(dialog).toContainText("Mariam");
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

    const done = page.getByRole("status").filter({ hasText: "Session cancelled" });
    await expect(done).toContainText("is free again.");
    await expect(done).toContainText("Sat 5 Dec, 4:00 PM");
    await expect(later).toContainText("Cancelled");
    await expect(later.getByRole("link", { name: "Book again" })).toHaveAttribute(
      "href",
      "/en/dashboard/sessions/book",
    );
    await expect(later.getByRole("button", { name: "Cancel session" })).toHaveCount(0);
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
