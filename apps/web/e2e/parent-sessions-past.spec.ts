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
      note: {
        id: "n1",
        text: "Layla reads short words smoothly now.",
        createdAt: "2026-12-10T15:05:00.000Z",
        reply: null,
        readAt: null,
      },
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

async function openPast(page: Page, locale: "en" | "ar", past = PAST, fail = false, follow = true) {
  const state = { fail, replies: [] as object[], read: [] as object[] };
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
    if (path === `/api/v1/children/${LAYLA}/session-notes/read`) {
      state.read.push(route.request().postDataJSON() as object);
      return ok({ read: 1 });
    }
    if (path === `/api/v1/children/${LAYLA}/session-notes/n1/reply`) {
      const body = route.request().postDataJSON() as { text: string };
      state.replies.push(body);
      if (state.replies.length === 1)
        return route.fulfill({ status: 500, json: { message: "Failed" } });
      return ok({
        note: {
          id: "n1",
          text: "Layla reads short words smoothly now.",
          createdAt: "2026-12-10T15:05:00.000Z",
          reply: { text: body.text, createdAt: "2026-12-10T16:10:00.000Z" },
        },
      });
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
  if (!follow) return state;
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

test("shows the teacher's note and sends the parent's one reply", async ({ page }) => {
  const state = await openPast(page, "en");
  const card = cards(page).nth(0);
  await expect(card).toContainText("Teacher’s note");
  await expect(card).toContainText("Layla reads short words smoothly now.");
  await expect(cards(page).nth(1)).not.toContainText("Teacher’s note");

  const box = card.getByRole("textbox", { name: "Your reply to Ustadha Mariam" });
  await box.fill("  Thank you!  ");
  await card.getByRole("button", { name: "Send reply" }).click();
  // The first try fails: what the parent wrote stays.
  await expect(card.getByRole("alert")).toBeVisible();
  await expect(box).toHaveValue("  Thank you!  ");
  await card.getByRole("button", { name: "Send reply" }).click();
  await expect(card).toContainText("Your reply");
  await expect(card).toContainText("Thank you!");
  await expect(box).toHaveCount(0);
  expect(state.replies).toEqual([{ text: "Thank you!" }, { text: "Thank you!" }]);
});

test("Upcoming shows the new note; Reply opens it on its box and marks it read", async ({
  page,
}) => {
  const state = await openPast(page, "en", PAST, false, false);
  const notes = page.getByRole("region", { name: "Teacher notes" });
  await expect(notes).toContainText("1 new");
  await expect(notes).toContainText(/Ustadha Mariam.? · for .?Layla/);
  await expect(notes).toContainText("“Layla reads short words smoothly now.”");
  expect(state.read).toEqual([]);

  await notes.getByRole("link", { name: "Reply" }).click();
  await expect(page).toHaveURL(/\/dashboard\/sessions\/past(\?|$)/);
  await expect(page.getByRole("textbox", { name: "Your reply to Ustadha Mariam" })).toBeFocused();
  await expect.poll(() => state.read).toContainEqual({ noteIds: ["n1"] });
});

test("Upcoming has no notes card once every note was seen, in Arabic too", async ({ page }) => {
  const seen = (PAST[LAYLA] ?? []).map((item) => ({ ...item, note: null }));
  await openPast(page, "ar", { [LAYLA]: seen }, false, false);
  await expect(page.getByRole("region", { name: "جلساتك الفردية" })).toBeVisible();
  await expect(page.getByRole("region", { name: "ملاحظات المعلمين" })).toHaveCount(0);
});
