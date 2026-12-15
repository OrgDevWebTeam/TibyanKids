import { test, expect, type Page } from "@playwright/test";

// Group sessions for parents (Figma "Parent Dashboard", 14 · Sessions: Overview, Choosing children,
// Seat booked; docs/contracts/lessons.md). Synthetic data: the API answers are mocked, Google Meet
// is a stub page, and the clock is fixed.

const LAYLA = "c00000000000000000000001";
const YUSUF = "c00000000000000000000002";
const TEACHER = "64b000000000000000000001";
const LETTERS = "a00000000000000000000001";
const STORY = "a00000000000000000000002";
// Tuesday 1 December 2026, 12:00 in Amman (UTC+3); Arabic letters is on Thursday at 17:00.
const NOW = new Date(Date.UTC(2026, 11, 1, 9, 0));
const STARTS = "2026-12-03T14:00:00.000Z";

const child = (id: string, name: string) => ({
  id,
  name,
  gender: "female",
  dateOfBirth: "2019-05-01T00:00:00.000Z",
  ageBand: "6-8",
  status: "active",
  hasPin: true,
});

type Options = { seated?: string[]; refuse?: string; notice?: boolean; seats?: number };

async function mockParent(page: Page, options: Options = {}) {
  const { refuse, notice = false, seats = 4 } = options;
  const seated = new Set(options.seated);
  const calls: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const { pathname: path } = new URL(request.url());
    const ok = (body: object = {}) => route.fulfill({ json: { status: "success", ...body } });
    const childId = path.split("/")[4] ?? "";

    if (path === "/api/v1/auth/login") {
      return ok({
        token: "e2e-parent-token",
        user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
        family: { id: "f00000000000000000000001" },
      });
    }
    if (path === "/api/v1/children")
      return ok({ children: [child(LAYLA, "Layla"), child(YUSUF, "Yusuf")] });
    if (path.startsWith("/api/v1/consents/"))
      return ok({ consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }] });
    if (path === "/api/v1/notifications" && notice) {
      return ok({
        unread: 1,
        next: null,
        notifications: [
          {
            id: "n1",
            type: "lesson_starting",
            title: { en: "The group session starts soon.", ar: "جلسة المجموعة تبدأ قريبًا." },
            childId: LAYLA,
            groupSessionId: LETTERS,
            read: false,
            createdAt: "2026-12-03T13:45:20.000Z",
          },
        ],
      });
    }
    if (path.endsWith("/teachers")) {
      return ok({
        bookingMinutes: 30,
        familyTimeZone: "Asia/Amman",
        teachers: [{ id: TEACHER, name: "Mariam", timeZone: "Asia/Amman", windows: [], taken: [] }],
      });
    }
    if (path.endsWith("/bookings")) return ok({ bookings: [] });
    if (path.endsWith("/group-sessions")) {
      const session = {
        description: "",
        minutes: 45,
        seats: 6,
        hasMeetingLink: true,
        status: "active",
        teacher: { id: TEACHER, name: "Mariam" },
      };
      return ok({
        sessions: [
          {
            ...session,
            id: LETTERS,
            title: "Arabic letters",
            subject: "arabic",
            ageBand: null,
            startsAt: STARTS,
            endsAt: "2026-12-03T14:45:00.000Z",
            seatsLeft: seats - seated.size,
            enrolled: seated.has(childId),
          },
          {
            ...session,
            id: STORY,
            title: "Story time",
            subject: "arabic",
            ageBand: "6-8",
            startsAt: "2026-12-07T13:30:00.000Z",
            endsAt: "2026-12-07T14:15:00.000Z",
            seatsLeft: 0,
            enrolled: false,
          },
        ],
      });
    }
    if (/\/(enroll|leave|room)$/.test(path)) {
      calls.push(`${request.method()} ${path}`);
      if (path.endsWith("/enroll")) {
        if (childId === refuse)
          return route.fulfill({ status: 409, json: { status: "fail", message: "Busy" } });
        seated.add(childId);
        return ok({ session: {} });
      }
      if (path.endsWith("/leave")) {
        seated.delete(childId);
        return ok();
      }
      return ok({
        room: {
          provider: "google_meet",
          url: "https://meet.google.com/abc-defg-hij",
          opensAt: "2026-12-03T13:45:00.000Z",
          startsAt: STARTS,
          closesAt: "2026-12-03T14:45:00.000Z",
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

async function signIn(page: Page, locale: "en" | "ar" = "en", now = NOW) {
  await page.clock.setFixedTime(now);
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page
    .getByRole("button", { name: locale === "en" ? "Start session" : "ابدأ الجلسة" })
    .click();
  await page.waitForURL(/\/(en|ar)\/dashboard\?child=/);
}

async function openSessions(page: Page, locale: "en" | "ar" = "en", now = NOW) {
  await signIn(page, locale, now);
  await page.evaluate((path) => {
    history.pushState({}, "", path);
    dispatchEvent(new PopStateEvent("popstate"));
  }, `/${locale}/dashboard/sessions`);
}

const cardsOf = (page: Page) =>
  page.getByRole("region", { name: "Upcoming group sessions" }).getByRole("listitem");
const call = (method: string, childId: string, action: string) =>
  `${method} /api/v1/children/${childId}/group-sessions/${LETTERS}/${action}`;

test("a parent books seats for both children, then cancels them", async ({ page }) => {
  const calls = await mockParent(page);
  await openSessions(page);

  const cards = cardsOf(page);
  await expect(cards).toHaveCount(2);
  const card = cards.first();
  await expect(card).toContainText("Open to all children");
  await expect(card).toContainText("5:00–5:45 PM");
  await expect(cards.nth(1)).toContainText("Ages 6–8");
  await expect(cards.nth(1).getByRole("button", { name: "Session is full" })).toBeDisabled();

  await card.getByRole("button", { name: "Book your seat" }).click();
  const picker = card.getByRole("group", { name: "Who is this seat for?" });
  await expect(picker.getByRole("checkbox", { name: "All children" })).toBeFocused();
  await expect(picker.getByRole("checkbox", { name: "Layla" })).toBeChecked();
  await picker.getByText("Yusuf").click();
  await expect(card.getByRole("button", { name: "Confirm 1 seat" })).toBeEnabled();
  await expect(picker.getByRole("checkbox", { name: "All children" })).not.toBeChecked();
  await picker.getByText("All children").click();
  await card.getByRole("button", { name: "Confirm 2 seats" }).click();

  await expect(card.getByRole("button", { name: "Booked · 2 seats" })).toBeDisabled();
  await expect(card).toContainText(/For .*Layla.* and .*Yusuf/);
  expect(calls).toEqual([call("POST", LAYLA, "enroll"), call("POST", YUSUF, "enroll")]);

  await card.getByRole("button", { name: "Cancel session" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Thu 3 Dec · 5:00–5:45 PM");
  await dialog.getByRole("button", { name: "Cancel session" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/Your seats in .*Arabic letters.* are free again/)).toBeVisible();
  await expect(card.getByRole("button", { name: "Book your seat" })).toBeVisible();
  expect(calls.slice(2)).toEqual([call("PATCH", LAYLA, "leave"), call("PATCH", YUSUF, "leave")]);
});

test("a refused seat is said, and the other child keeps theirs", async ({ page }) => {
  await mockParent(page, { refuse: YUSUF });
  await openSessions(page);
  const card = cardsOf(page).first();
  await card.getByRole("button", { name: "Book your seat" }).click();
  await card.getByRole("button", { name: "Confirm 2 seats" }).click();
  await expect(card.getByRole("alert")).toContainText("couldn’t book every seat");
  await expect(card.getByRole("button", { name: "Booked · 1 seat" })).toBeVisible();
});

test("no more children can be chosen than there are seats", async ({ page }) => {
  await mockParent(page, { seats: 1 });
  await openSessions(page);
  const card = cardsOf(page).first();
  await card.getByRole("button", { name: "Book your seat" }).click();
  await expect(card.getByRole("checkbox", { name: "All children" })).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Confirm 1 seat" })).toBeEnabled();
  await card.getByText("Yusuf").click();
  await expect(card).toContainText("Only 1 seat is left.");
  await expect(card.getByRole("button", { name: "Confirm 2 seats" })).toBeDisabled();
});

test("Join opens Google Meet from 15 minutes before, and cancelling is closed", async ({
  page,
}) => {
  const calls = await mockParent(page, { seated: [LAYLA] });
  await openSessions(page, "en", new Date("2026-12-03T13:46:00.000Z"));
  const card = cardsOf(page).first();
  await expect(card.getByRole("button", { name: "Cancel session" })).toBeDisabled();
  const popup = page.waitForEvent("popup");
  await card.getByRole("button", { name: "Join this session" }).click();
  await expect(await popup).toHaveURL("https://meet.google.com/abc-defg-hij");
  expect(calls).toEqual([call("POST", LAYLA, "room")]);
});

test("the bell says a group session starts, with Join", async ({ page }) => {
  const calls = await mockParent(page, { seated: [LAYLA], notice: true });
  await signIn(page, "en", new Date("2026-12-03T13:46:00.000Z"));
  const menu = page.getByRole("region", { name: "Notifications" });
  await expect(menu).toContainText(/Layla’s lesson starts in 14 minutes/);
  await expect(menu).toContainText(/Arabic letters.* with .*Mariam/);
  const popup = page.waitForEvent("popup");
  await menu.getByRole("button", { name: "Join this session" }).click();
  await popup;
  expect(calls).toContain(call("POST", LAYLA, "room"));
});

for (const [locale, width] of [
  ["en", 1440],
  ["ar", 1440],
  ["ar", 390],
] as const) {
  test(`the seat picker fits the page (${locale}, ${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await mockParent(page);
    await openSessions(page, locale);
    const book = page.getByRole("button", { name: /^(Book your seat|احجزوا مقعدكم)$/ });
    await book.click();
    await expect(page.getByRole("group", { name: /seat for|لمن هذا المقعد/ })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
