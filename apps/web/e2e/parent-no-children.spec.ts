import { test, expect } from "@playwright/test";

// A parent who just signed up and has no child yet, with a mocked API: the family's own pages work,
// and only a child's pages ask for the first child.

const PARENT = {
  token: "e2e-parent-token",
  user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
  family: { id: "f00000000000000000000001" },
};

const NOTICE = {
  id: "n1",
  type: "payment_failed",
  title: { en: "We could not take your payment.", ar: "تعذّر تحصيل الدفعة." },
  read: false,
  createdAt: "2026-12-13T06:20:00.000Z",
};

const TEACHER = {
  id: "64b000000000000000000001",
  name: "Mariam",
  timeZone: "Asia/Amman",
  windows: [],
  taken: [],
  subjects: ["quran"],
  busySlots: [],
};
const inHours = (hours: number) => new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();

// Tomorrow at 16:00 in Amman (UTC+3), as the API gives a free time.
const tomorrow = new Date(Date.now() + 27 * 60 * 60 * 1000);
const DAY = tomorrow.toISOString().slice(0, 10);
const FREE = {
  weekday: tomorrow.getUTCDay(),
  start: "16:00",
  date: DAY,
  startsAt: `${DAY}T13:00:00.000Z`,
};

let notices: (typeof NOTICE)[];
let childCalls: string[];

test.beforeEach(async ({ page }) => {
  notices = [];
  childCalls = [];
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    if (path === "/auth/login") return route.fulfill({ json: PARENT });
    if (path === "/children") return route.fulfill({ json: { status: "success", children: [] } });
    if (path.startsWith("/children/")) childCalls.push(path);
    if (path === "/families/me/group-sessions")
      return route.fulfill({
        json: {
          status: "success",
          sessions: [
            {
              id: "a00000000000000000000001",
              title: "Tajweed together",
              subject: "quran",
              ageBand: "6-8",
              startsAt: inHours(48),
              endsAt: inHours(49),
              seatsLeft: 4,
              hasMeetingLink: true,
              teacher: { id: TEACHER.id, name: TEACHER.name },
            },
          ],
        },
      });
    if (path === "/families/me/teachers")
      return route.fulfill({
        json: {
          status: "success",
          bookingMinutes: 30,
          familyTimeZone: "Asia/Amman",
          teachers: [{ ...TEACHER, freeSlots: [FREE] }],
        },
      });
    if (path === `/families/me/teachers/${TEACHER.id}/profile`)
      return route.fulfill({
        json: {
          status: "success",
          teacher: {
            ...TEACHER,
            background: "Ten years with children.",
            experiences: [],
            qualifications: [],
            nextFreeSlot: null,
          },
        },
      });
    if (path === "/notifications")
      return route.fulfill({
        json: { status: "success", unread: notices.length, next: null, notifications: notices },
      });
    return route.fulfill({ status: 404, json: { status: "fail" } });
  });
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/en\/dashboard$/);
});

test("every session shows without a child, and booking asks for one first", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Let’s add your first child" })).toBeVisible();
  await page.getByRole("link", { name: "Sessions", exact: true }).click();
  const main = page.locator("main");
  await expect(main.getByRole("heading", { level: 1, name: "Sessions" })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Tajweed together" })).toBeVisible();
  const dialog = page.getByRole("dialog", { name: "Add your child first" });
  await main.getByRole("button", { name: /Book/ }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await expect(main.getByText(/No one-to-one sessions yet/)).toBeVisible();
  await main.getByRole("link", { name: "Past sessions" }).click();
  await expect(main.getByText("No past sessions in the last 4 weeks.")).toBeVisible();
  await main.getByRole("link", { name: "Book a one-to-one session" }).click();
  await expect(main.getByText("Mariam").first()).toBeVisible();
  await main.getByRole("button", { name: /About/ }).click();
  await expect(main.getByText("Ten years with children.")).toBeVisible();
  await main.getByRole("button", { name: "Pick another time" }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await main.getByRole("button", { name: /^Book/ }).click();
  await dialog.getByRole("link", { name: "Add child" }).click();
  await expect(page).toHaveURL(/\/en\/dashboard\/add-child$/);
  expect(childCalls).toEqual([]);
});

test("notifications work without a child, also one that comes while the page is open", async ({
  page,
}) => {
  await page.goto("/en/dashboard/notifications");
  await expect(page.locator("main").getByText("No notifications yet")).toBeVisible();
  const bell = page.locator("header").getByRole("button", { name: /^Notifications/ });
  await expect(bell).toHaveAccessibleName("Notifications");
  notices = [NOTICE];
  // The dashboard looks again when the tab comes back, and every minute
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(bell).toHaveAccessibleName(/1/);
  await bell.click();
  await expect(page.locator("header").getByText(NOTICE.title.en)).toBeVisible();
  await page.reload();
  await expect(page.locator("main").getByText(NOTICE.title.en)).toBeVisible();
});

test("a child's pages still ask for the first child, in Arabic too", async ({ page }) => {
  for (const path of ["weekly", "growth", "tasks", "profile"]) {
    await page.goto(`/ar/dashboard/${path}`);
    await expect(page.getByRole("heading", { name: "لنُضِف طفلكم الأول" })).toBeVisible();
  }
  await page.goto("/ar/dashboard/sessions/book");
  await page.locator("main").getByRole("button", { name: /احجز/ }).first().click();
  await expect(page.getByRole("dialog", { name: "أضيفوا طفلكم أولًا" })).toBeVisible();
});
