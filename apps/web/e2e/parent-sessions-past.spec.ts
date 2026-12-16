import { test, expect, type Page } from "@playwright/test";

// Past sessions (Figma "Parent Dashboard", section 14 · Sessions · Past sessions): what every child
// of the family had in the last 4 weeks, newest first. Synthetic data: the API answers are mocked.

const LAYLA = "c00000000000000000000001";
const OMAR = "c00000000000000000000002";

const kid = (id: string, name: string) => ({
  id,
  name,
  gender: "female",
  dateOfBirth: "2019-05-01T00:00:00.000Z",
  ageBand: "6-8",
  status: "active",
  hasPin: true,
});

const PAST: Record<string, object[]> = {
  [LAYLA]: [
    {
      kind: "weekly",
      bookingId: "b1",
      date: "2026-12-10",
      startsAt: "2026-12-10T14:00:00.000Z",
      endsAt: "2026-12-10T14:30:00.000Z",
      title: "Reading short words",
      subject: null,
      joined: null,
      teacher: { id: "t1", name: "Ustadha Mariam" },
    },
    {
      kind: "weekly",
      bookingId: "b1",
      date: "2026-12-03",
      startsAt: "2026-12-03T14:00:00.000Z",
      endsAt: "2026-12-03T14:30:00.000Z",
      title: null,
      subject: null,
      joined: null,
      teacher: { id: "t1", name: "Ustadha Mariam" },
    },
  ],
  [OMAR]: [
    {
      kind: "group",
      groupSessionId: "g1",
      startsAt: "2026-12-07T15:00:00.000Z",
      endsAt: "2026-12-07T15:45:00.000Z",
      title: "Arabic letters",
      subject: "arabic",
      joined: null,
      teacher: { id: "t2", name: "Ustadh Ahmad" },
    },
  ],
};

async function openPast(page: Page, locale: "en" | "ar", past = PAST, fail = false) {
  const state = { fail };
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const ok = (body: object) => route.fulfill({ json: { status: "success", ...body } });
    if (path === "/api/v1/auth/login") {
      return ok({
        token: "e2e-parent-token",
        user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
        family: { id: "f00000000000000000000001" },
      });
    }
    if (path === "/api/v1/children")
      return ok({ children: [kid(LAYLA, "Layla"), kid(OMAR, "Omar")] });
    if (path.startsWith("/api/v1/consents/"))
      return ok({ consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }] });
    if (path.endsWith("/bookings")) return ok({ familyTimeZone: "Asia/Amman", bookings: [] });
    if (path.endsWith("/teachers")) return ok({ bookingMinutes: 30, teachers: [] });
    if (path.endsWith("/sessions/past")) {
      if (state.fail) return route.fulfill({ status: 500, json: { message: "Failed" } });
      return ok({ familyTimeZone: "Asia/Amman", sessions: past[path.split("/")[4] ?? ""] ?? [] });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page
    .getByRole("button", { name: locale === "en" ? "Start session" : "ابدأ الجلسة" })
    .click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 20000 });
  await page.goto(`/${locale}/dashboard/sessions`);
  await page
    .getByRole("link", { name: locale === "en" ? "Past sessions" : "الجلسات السابقة" })
    .click();
  await expect(page).toHaveURL(/\/dashboard\/sessions\/past(\?|$)/);
  return state;
}

const cards = (page: Page) => page.getByRole("region", { name: "Past sessions" }).locator("li");

test("lists every child's past sessions, newest first, in the family's time", async ({ page }) => {
  await openPast(page, "en");
  await expect(cards(page)).toHaveCount(3);
  await expect(cards(page).nth(0)).toContainText("Reading short words");
  await expect(cards(page).nth(0)).toContainText("Ustadha Mariam");
  await expect(cards(page).nth(0)).toContainText(/5:00.*5:30/);
  await expect(cards(page).nth(0)).toContainText(/For .?Layla/);
  await expect(cards(page).nth(1)).toContainText("Arabic letters");
  await expect(cards(page).nth(1)).toContainText(/Omar.? joined/);
  await expect(cards(page).nth(2)).toContainText("One-to-one session");

  await page.getByRole("link", { name: "Upcoming" }).click();
  await expect(page).toHaveURL(/\/dashboard\/sessions(\?|$)/);
});

test("says when there are none, in Arabic", async ({ page }) => {
  await openPast(page, "ar", {});
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByText("لا توجد جلسات سابقة في آخر 4 أسابيع.")).toBeVisible();
});

test("offers to try again when they cannot be read", async ({ page }) => {
  const state = await openPast(page, "en", PAST, true);
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(retry).toBeVisible({ timeout: 15000 });
  state.fail = false;
  await retry.click();
  await expect(cards(page)).toHaveCount(3);
});
