import { test, expect, type Page } from "@playwright/test";
import { freeSlotsIn } from "./free-slots";

// What the family's plan allows, on the parent's pages (docs/contracts/admin-plans.md, "Limits"): a
// way to the plans where there is nothing left, also when an admin changes the plan meanwhile.
// Synthetic data: the API answers are mocked and the clock is fixed.

const LAYLA = "c00000000000000000000001";
const OMAR = "c00000000000000000000002";
const TEACHER = "64b000000000000000000001";
const NOW = new Date(Date.UTC(2026, 11, 3, 14, 10));

const FREE = {
  plan: { key: "free", name: { en: "Free", ar: "مجانية" } },
  limits: {
    children: 1,
    oneToOne: 0,
    groupSessions: 0,
    levelUp: false,
    teacherReview: false,
    placementTest: false,
  },
  canAddChild: false,
  canBookFor: [] as string[],
  lockedChildren: [] as string[],
};
const OPEN = {
  plan: { key: "family", name: { en: "Family", ar: "العائلة" } },
  limits: {
    children: 5,
    oneToOne: 8,
    groupSessions: 4,
    levelUp: true,
    teacherReview: true,
    placementTest: true,
  },
  canAddChild: true,
  canBookFor: [LAYLA],
  lockedChildren: [] as string[],
};

/** The parent's API. The plan can be changed while the page is open. */
async function openAt(
  page: Page,
  path: string,
  plan: typeof FREE,
  { locale = "en", omar = false } = {},
) {
  const now = { plan };
  await page.route("**/api/v1/**", (route) => {
    const { pathname } = new URL(route.request().url());
    const ok = (body: object = {}) => route.fulfill({ json: { status: "success", ...body } });
    if (pathname === "/api/v1/auth/login")
      return ok({
        token: "e2e-parent-token",
        user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
        family: { id: "f00000000000000000000001" },
      });
    if (pathname === "/api/v1/families/me/plan") return ok(now.plan);
    if (pathname === "/api/v1/children")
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
          // Older than Layla, and added after her
          ...(omar
            ? [
                {
                  id: OMAR,
                  name: "Omar",
                  gender: "male",
                  dateOfBirth: "2016-05-01T00:00:00.000Z",
                  ageBand: "9-11",
                  status: "active",
                  hasPin: true,
                },
              ]
            : []),
        ],
      });
    if (pathname.startsWith("/api/v1/consents/"))
      return ok({ consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }] });
    if (pathname.endsWith("/teachers")) {
      const windows = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
        weekday,
        start: "00:00",
        end: "24:00",
      }));
      const freeSlots = freeSlotsIn(windows, NOW);
      return ok({
        bookingMinutes: 30,
        familyTimeZone: "Asia/Amman",
        teachers: [{ id: TEACHER, name: "Mariam", timeZone: "Asia/Amman", freeSlots }],
      });
    }
    if (pathname.endsWith("/bookings")) return ok({ bookings: [] });
    if (pathname.endsWith("/quran-progress")) {
      const name = { en: "Al-Ikhlas", ar: "الإخلاص" };
      const current = { surah: 112, name, ayah: 3, ayat: 4, ayatMemorized: 2, percent: 50 };
      return ok({ progress: { current, waitingForTeacher: 0, surahs: [] } });
    }
    if (pathname.endsWith("/group-sessions"))
      return ok({
        sessions: [
          {
            id: "a00000000000000000000001",
            title: "Arabic letters",
            subject: "arabic",
            ageBand: null,
            startsAt: "2026-12-05T14:00:00.000Z",
            endsAt: "2026-12-05T14:45:00.000Z",
            seatsLeft: 4,
            hasMeetingLink: true,
            teacher: { id: TEACHER, name: "Mariam" },
            enrolled: false,
            inPlan: now.plan.limits.groupSessions > 0,
          },
        ],
      });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.clock.setFixedTime(NOW);
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page
    .getByRole("button", { name: locale === "en" ? "Start session" : "ابدأ الجلسة" })
    .click();
  await expect(page).toHaveURL(new RegExp(`child=${LAYLA}`));
  // Inside the app, so the session stays
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, `/${locale}/dashboard/${path}`);
  return now;
}

const PLANS = "/en/dashboard/subscription/plans";

test("free: the teachers can be seen, not booked", async ({ page }) => {
  await openAt(page, "sessions/book", FREE);
  const main = page.getByRole("main");
  await expect(main.getByText("One-to-one sessions aren’t in your plan.")).toBeVisible();
  await expect(main.getByRole("button", { name: "Book", exact: true })).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Subscribe" })).toHaveAttribute("href", PLANS);
  await main.getByRole("button", { name: "About" }).click();
  await expect(main.getByRole("heading", { name: "Mariam" })).toBeVisible();
  await expect(main.getByRole("link", { name: "Subscribe" })).toHaveAttribute("href", PLANS);
  await expect(main.getByRole("button", { name: "Pick another time" })).toHaveCount(0);
});

test("free: subscribing takes the place of Add child, also at its own address", async ({
  page,
}) => {
  await openAt(page, "add-child", FREE);
  await expect(page.getByRole("link", { name: "Subscribe to add a child" })).toHaveAttribute(
    "href",
    PLANS,
  );
  await expect(page.getByRole("link", { name: "Add child" })).toHaveCount(0);
  const main = page.getByRole("main");
  await expect(main.getByText("Your plan has no place for another child.")).toBeVisible();
  await expect(main.getByRole("textbox")).toHaveCount(0);
});

test("free: group sessions and the teacher's review lead to the plans", async ({ page }) => {
  await openAt(page, "sessions", FREE);
  const group = page.getByRole("region", { name: "Upcoming group sessions" });
  await expect(group.getByText("Arabic letters")).toBeVisible();
  await expect(group.getByRole("button", { name: "Book your seat" })).toHaveCount(0);
  await expect(group.getByRole("link", { name: "Subscribe" })).toHaveAttribute("href", PLANS);
  await expect(page.getByText("A teacher’s review isn’t in your plan.")).toBeVisible();
  await expect(page.getByRole("link", { name: "See the teachers" })).toHaveCount(2);
});

test("free: Quran progress promises no teacher's review", async ({ page }) => {
  await openAt(page, "quran", FREE);
  const main = page.getByRole("main");
  await expect(
    main.getByText("A teacher’s review isn’t in your plan", { exact: true }),
  ).toBeVisible();
  await expect(main.getByRole("link", { name: "Subscribe" })).toHaveAttribute("href", PLANS);
  await expect(main.getByText("If needed: the teacher reviews")).toHaveCount(0);
  // Said once: the empty cards about reviews are left out
  await expect(main.getByText("Pending review")).toHaveCount(0);
  await expect(main.getByText("Teacher reviews")).toHaveCount(0);
});

test("a child the plan has no place for is locked, until it has one", async ({ page }) => {
  const now = await openAt(
    page,
    `quran?child=${OMAR}`,
    { ...FREE, lockedChildren: [OMAR] },
    { omar: true },
  );
  const children = page.getByRole("navigation", { name: "Your children" });
  await expect(children.getByText("Omar")).toBeVisible();
  await expect(children.getByText("Locked: not in your plan")).toBeVisible();
  await expect(children.getByRole("link", { name: /Omar/ })).toHaveCount(0);
  await expect(children.getByRole("button", { name: /Omar/ })).toHaveCount(0);
  await expect(children.getByRole("link", { name: /Layla/ })).toBeVisible();
  // The locked child's address opens the other one
  await expect(page).toHaveURL(new RegExp(`child=${LAYLA}`));
  // A bigger plan opens them on the same page
  now.plan = OPEN;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(children.getByRole("link", { name: /Omar/ })).toBeVisible();
  await expect(children.getByText("Locked: not in your plan")).toHaveCount(0);
});

test("a change of the plan reaches the open page", async ({ page }) => {
  const now = await openAt(page, "sessions", FREE);
  const group = page.getByRole("region", { name: "Upcoming group sessions" });
  await expect(group.getByRole("link", { name: "Subscribe" })).toBeVisible();
  now.plan = OPEN;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(group.getByRole("button", { name: "Book your seat" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Add child" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Book a one-to-one session" })).toHaveCount(2);
  // A paid plan with nothing left says Upgrade
  now.plan = { ...OPEN, canAddChild: false, canBookFor: [] };
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("link", { name: "Upgrade to add a child" })).toBeVisible();
  await expect(page.getByRole("link", { name: "See the teachers" })).toHaveCount(2);
});
