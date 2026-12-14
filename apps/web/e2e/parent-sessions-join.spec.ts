import { test, expect, type Page } from "@playwright/test";

// Joining a one-to-one session (Figma "Parent Dashboard", 14 · Sessions: Join this session, Join
// locked, How joining works). Join opens the lesson's Google Meet link from 15 minutes before it
// starts, once the teacher has saved the link (docs/contracts/lessons.md). Synthetic data: the API
// answers are mocked, Google Meet is a stub page, and the clock is fixed.

const LAYLA = "c00000000000000000000001";
const TEACHER = "64b000000000000000000001";
const MEET = "https://meet.google.com/abc-defg-hij";
// Thursday 3 December 2026, 17:10 in Amman (UTC+3).
const NOW = new Date(Date.UTC(2026, 11, 3, 14, 10));

const lesson = (
  id: string,
  weekday: number,
  start: string,
  end: string,
  hasMeetingLink = true,
) => ({
  id,
  teacherId: TEACHER,
  childId: LAYLA,
  weekday,
  start,
  end,
  minutes: 30,
  timeZone: "Asia/Amman",
  status: "active",
  hasMeetingLink,
});
// Today at 17:20, in 10 minutes; Saturday at 16:00; and a Sunday lesson with no link yet.
const SOON = lesson("b00000000000000000000001", 4, "17:20", "17:50");
const LATER = lesson("b00000000000000000000002", 6, "16:00", "16:30");
const NO_LINK = lesson("b00000000000000000000003", 0, "16:00", "16:30", false);

/** The parent's API: Layla, her teacher Mariam, three weekly lessons; the room as asked. */
async function mockParent(page: Page, room: "open" | "fails") {
  const rooms: string[] = [];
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
    if (path === `/api/v1/children/${LAYLA}/bookings`) {
      return ok({ bookings: [SOON, LATER, NO_LINK] });
    }
    if (path.endsWith("/room") && request.method() === "POST") {
      rooms.push(path);
      if (room === "fails") return route.fulfill({ status: 500, json: { message: "No" } });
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
  // Google Meet itself is never reached: a stub page stands in for it.
  await page
    .context()
    .route("https://meet.google.com/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<title>Meet stub</title>" }),
    );
  return rooms;
}

/** Signs the synthetic parent in and opens Sessions. */
async function openSessions(page: Page, locale: "en" | "ar" = "en") {
  await page.clock.setFixedTime(NOW);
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

const cards = (page: Page) =>
  page
    .getByRole("region", { name: /Your one-to-one sessions|جلساتك الفردية/ })
    .getByRole("listitem");

test.describe("Joining a session", () => {
  test("Join opens the Google Meet link in a new tab, only from 15 minutes before", async ({
    page,
  }) => {
    const rooms = await mockParent(page, "open");
    await openSessions(page);

    const list = cards(page);
    await expect(list).toHaveCount(3);
    // Soonest first: today's lesson can be joined; Saturday's is too far; Sunday's has no link.
    const join = (index: number) =>
      list.nth(index).getByRole("button", { name: "Join this session" });
    await expect(join(0)).toBeEnabled();
    await expect(join(1)).toBeDisabled();
    await expect(join(2)).toBeDisabled();

    const popup = page.waitForEvent("popup");
    await join(0).click();
    const meet = await popup;
    await meet.waitForURL(MEET);
    expect(rooms).toEqual([`/api/v1/children/${LAYLA}/bookings/${SOON.id}/room`]);
    // Google Meet gets no way back to the page, and the parent stays on Sessions.
    expect(await meet.evaluate(() => window.opener)).toBeNull();
    await expect(page).toHaveURL(new RegExp(`/en/dashboard/sessions\\?child=${LAYLA}$`));
  });

  test("a Join that fails closes its tab and says so", async ({ page }) => {
    await mockParent(page, "fails");
    await openSessions(page, "ar");

    const popup = page.waitForEvent("popup");
    await cards(page).first().getByRole("button", { name: "انضم إلى الجلسة" }).click();
    // The blank tab may close before the test looks: it only has to be gone.
    const tab = await popup;
    await expect.poll(() => tab.isClosed()).toBe(true);
    await expect(page.getByRole("alert")).toContainText("تعذّر فتح رابط الجلسة");
  });
});
