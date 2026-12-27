import { expect, test, type Page } from "./test";
import { openSignedIn } from "./admin-session";

// Coupons on their own page, with a mocked API. The rules are tested in
// apps/api/tests/features/admin/admin-change-plan.test.js.
const id = (n: number) => String(n).repeat(24);
const coupon = (n: number, code: string, state: string, more = {}) => ({
  id: id(n),
  code,
  percent: 20,
  plans: [],
  holders: [],
  startsAt: "2026-12-01T00:00:00.000Z",
  endsAt: "2027-01-01T00:00:00.000Z",
  duration: { count: 1, unit: "month" },
  maxFamilies: 100,
  used: 0,
  state,
  createdAt: "2026-12-01T00:00:00.000Z",
  ...more,
});
const FREE = { key: "free", name: { en: "Free", ar: "المجانية" } };
const FAMILY = { key: "family", name: { en: "Family", ar: "العائلة" } };
const PLUS = { key: "family_plus", name: { en: "Family+", ar: "العائلة+" } };
const LIST = {
  coupons: [
    coupon(1, "WELCOME", "live", {
      percent: 100,
      used: 12,
      money: { payments: 12, free: 0, off: 11400, charged: 11400 },
      holders: [FAMILY],
      plans: [PLUS],
    }),
    coupon(2, "NEWYEAR", "scheduled"),
    coupon(3, "SUMMER", "expired", { used: 4 }),
    coupon(4, "FIRST10", "used_up", { maxFamilies: 10, used: 10 }),
    coupon(5, "FRIENDS", "off", { endsAt: null, duration: null, maxFamilies: null }),
  ],
  plans: [FAMILY, PLUS],
  holders: [FREE, FAMILY, PLUS],
  limits: { code: [3, 20], percent: [1, 100], duration: [1, 100], families: [1, 1000000] },
  timeZone: "UTC",
};

async function open(page: Page, locale = "en") {
  const sent: { path: string; body: Record<string, unknown> }[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1/admin", "");
    if (request.method() === "POST")
      sent.push({ path, body: request.postDataJSON() as Record<string, unknown> });
    if (path === "/reauthentication")
      return route.fulfill({ json: { confirmationId: "one-time", remainingMs: 60000 } });
    if (path.startsWith("/coupons"))
      return route.fulfill({
        json: request.method() === "GET" ? LIST : { auditId: "c".repeat(24) },
      });
    return route.fulfill({ status: 503, json: {} });
  });
  await openSignedIn(page, `/${locale}/admin/subscriptions/coupons`, "admin", "platform_admin");
  return sent;
}
async function confirm(page: Page) {
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Your password").fill("secret");
  await dialog.getByRole("button", { name: "Confirm and apply" }).click();
  await dialog.getByRole("button", { name: "Done" }).click();
}
const ticket = (page: Page, code: string) =>
  page.getByRole("listitem", { name: code, exact: true });

test("shows every state, and how much of each coupon is used", async ({ page }) => {
  await open(page);
  for (const [code, state, used] of [
    ["WELCOME", "Live", "12 of 100 families"],
    ["NEWYEAR", "Scheduled", "0 of 100 families"],
    ["SUMMER", "Expired", "4 of 100 families"],
    ["FIRST10", "Used up", "10 of 10 families"],
    ["FRIENDS", "Turned off", "0 families"],
  ] as const) {
    await expect(ticket(page, code).getByText(state, { exact: true })).toBeVisible();
    await expect(ticket(page, code).getByText(used, { exact: true })).toBeVisible();
  }
  await expect(ticket(page, "WELCOME").getByText("100% off")).toBeVisible();
  await expect(ticket(page, "WELCOME").getByText("Family", { exact: true })).toBeVisible();
  await expect(ticket(page, "WELCOME").getByText("Family+", { exact: true })).toBeVisible();
  await expect(ticket(page, "WELCOME").getByText("Families were charged$114")).toBeVisible();
  await expect(ticket(page, "SUMMER").getByText("No payment yet")).toBeVisible();
  await expect(ticket(page, "NEWYEAR").getByText("All plans")).toBeVisible();
  await expect(ticket(page, "NEWYEAR").getByText("Everyone")).toBeVisible();
  await page.getByRole("button", { name: "Expired", exact: true }).click();
  await expect(page.getByRole("list", { name: "Coupons" }).getByRole("listitem")).toHaveCount(1);
});

test("generates a coupon and saves it by itself", async ({ page }) => {
  const sent = await open(page);
  await page.getByRole("button", { name: "New coupon" }).click();
  const form = page.getByRole("form", { name: "New coupon" });
  const code = form.getByLabel("Coupon code");
  const first = await code.inputValue();
  expect(first).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  await form.getByRole("button", { name: "Generate" }).click();
  await expect(code).not.toHaveValue(first);
  const percent = form.getByLabel("Percent off", { exact: true });
  await percent.fill("101");
  await form.getByRole("button", { name: "Create coupon" }).click();
  await expect(form.getByText("Enter a number from 1 to 100")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await percent.fill("100");
  await expect(form.getByText(/^That payment is free/)).toBeVisible();
  await form.getByLabel("How long it works", { exact: true }).fill("2");
  await form.getByLabel("Days, weeks, months or years").selectOption("week");
  await form.getByLabel("How many families can use it", { exact: true }).fill("30");
  await form.getByRole("button", { name: "Create coupon" }).click();
  await expect(form.getByText("Choose at least one plan.")).toBeVisible();
  await expect(form.getByText("Choose who can use it.")).toBeVisible();
  const who = form.getByRole("group", { name: "Who can use this coupon?" });
  const plan = form.getByRole("group", { name: "Which plan does it give a discount on?" });
  const press = (group: typeof who, name: string) =>
    group.getByRole("button", { name, exact: true }).click();
  // A family is on Free, but nothing can be taken off it
  await expect(who.getByRole("button", { name: "Free" })).toBeVisible();
  await expect(plan.getByRole("button", { name: "Free" })).toHaveCount(0);
  await press(plan, "Family+");
  // Taking the only plan away does not make it one for all plans
  await press(plan, "Family+");
  await expect(plan.getByRole("button", { name: "All plans" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(form.getByText("Choose at least one plan.")).toBeVisible();
  await press(plan, "Family+");
  await press(who, "Family");
  await expect(form.getByText("Families on Family get 100% off Family+.")).toBeVisible();
  const made = await code.inputValue();
  await form.getByRole("button", { name: "Create coupon" }).click();
  await expect(
    page
      .getByRole("dialog")
      .getByText(
        `${made} · 100% off · Who can use it: Family · Discount on: Family+ · 2 weeks · 30 families`,
      ),
  ).toBeVisible();
  await confirm(page);
  expect(sent.at(-1)).toMatchObject({
    path: "/coupons",
    body: {
      code: made,
      percent: 100,
      plans: ["family_plus"],
      holders: ["family"],
      startsOn: null,
      duration: { count: 2, unit: "week" },
      maxFamilies: 30,
      password: "secret",
    },
  });
  await expect(form).toHaveCount(0);
});

test("turns a coupon off and on, and deletes only one nobody used", async ({ page }) => {
  const sent = await open(page);
  await expect(page.getByRole("button", { name: "Delete: WELCOME" })).toHaveCount(0);
  for (const [button, path] of [
    ["Turn off: WELCOME", `/coupons/${id(1)}/turn-off`],
    ["Turn on: FRIENDS", `/coupons/${id(5)}/turn-on`],
    ["Delete: NEWYEAR", `/coupons/${id(2)}/delete`],
  ] as const) {
    await page.getByRole("button", { name: button }).click();
    await confirm(page);
    expect(sent.at(-1)?.path).toBe(path);
  }
});

test("fits a phone in Arabic", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await open(page, "ar");
  await page.getByRole("button", { name: "قسيمة جديدة" }).click();
  await expect(ticket(page, "WELCOME").getByText("سارية")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
