import { expect, test, type Page } from "./test";
import { openSignedIn } from "./admin-session";

// Parents and their plans with a mocked API. The rules are tested in
// apps/api/tests/features/admin/admin-subscriptions.test.js.
const row = (more: object = {}) => ({
  id: "a".repeat(24),
  name: "Huda Khalil",
  type: "family",
  state: "active",
  paymentStartedAt: "2026-02-13T22:30:00.000Z",
  pays: { amount: 1900, currency: "USD", cycle: "monthly" },
  method: { provider: "card", brand: "VISA", label: "Visa •••• 1234" },
  payer: { type: "parent", name: "Huda Khalil" },
  receipt: { number: "TK-2026-000042", paidAt: "2026-11-13T22:30:00.000Z", refunded: false },
  ...more,
});
const free = row({
  id: "b".repeat(24),
  name: "Lina Odeh",
  type: "free",
  state: null,
  paymentStartedAt: null,
  pays: { amount: 0, currency: "USD", cycle: null },
  method: null,
  payer: null,
  receipt: null,
});
const totals = {
  accounts: 8718,
  onPlan: 3078,
  types: { free: 5640, starter: 1420, family: 1236, family_plus: 400, custom: 22 },
};
const full = { totals, items: [row(), free], total: 8718, pages: 1090, timeZone: "Asia/Amman" };
type Body = { search?: string; type?: string; page: number; limit: number };
type Reply = { status?: number; json: object; wait?: Promise<void> };

async function openSubscriptions(
  page: Page,
  reply: (body: Body) => Reply,
  { role = "platform_admin", locale = "en", at = "" } = {},
) {
  const sent: Body[] = [];
  await page.route("**/api/v1/**", (r) => r.fulfill({ status: 503, json: {} }));
  await page.route("**/api/v1/admin/subscriptions/search", async (r) => {
    const body = r.request().postDataJSON() as Body;
    sent.push(body);
    const { status = 200, json, wait } = reply(body);
    await wait;
    await r.fulfill({ status, json });
  });
  await openSignedIn(page, `/${locale}/admin/subscriptions${at}`, "admin", role);
  return sent;
}

test("says who really paid, how much, and with which coupon", async ({ page }) => {
  const receipt = { number: "TK-2026-000043", paidAt: "2026-12-01T09:00:00.000Z", refunded: false };
  const half = { ...receipt, amount: 950, currency: "USD", coupon: { code: "HALF", percent: 50 } };
  const none = { ...receipt, amount: 0, currency: "USD", coupon: { code: "ALL", percent: 100 } };
  const nextCoupon = { code: "NEXT", percent: 25 };
  await openSubscriptions(page, () => ({
    json: {
      ...full,
      paying: { total: 1200, types: { family: 700, starter: 500 } },
      items: [
        row({ receipt: half, nextCoupon }),
        row({
          id: "c".repeat(24),
          name: "Rana",
          payer: null,
          paymentStartedAt: null,
          activated: { at: none.paidAt, coupon: none.coupon },
          nextPayment: { at: "2027-01-01T09:00:00.000Z", amount: 1900, currency: "USD" },
          receipt: none,
        }),
      ],
    },
  }));
  const main = page.locator("main");
  await expect(main.getByText("8,718 accounts · 3,078 on a plan · 1,200 paying")).toBeVisible();
  await expect(main.locator("dl > div").nth(2)).toHaveText("Family1,236 accounts700 paying");
  const huda = main.getByRole("row", { name: /Huda/ });
  await expect(huda).toContainText("Charged: $9.50HALF · 50% off");
  await expect(huda).toContainText("Next payment: NEXT · 25% off");
  const rana = main.getByRole("row", { name: /Rana/ });
  await expect(rana).toContainText("1 Dec 2026Activated by coupon: ALL · 100% off");
  await expect(rana).toContainText("$19 / monthNext payment: 1 Jan 2027");
  // Each fact once: the receipt is of the payment that activated the plan
  await expect(rana.getByText("1 Dec 2026")).toHaveCount(1);
  await expect(rana.getByText("ALL · 100% off")).toHaveCount(1);
  await expect(rana).toContainText("Charged: $0");
});

test("shows the totals, plans, amounts and payers", async ({ page }) => {
  const incomplete = row({
    id: "c".repeat(24),
    name: "Rana",
    type: "starter",
    state: "past_due",
    paymentStartedAt: null,
    pays: null,
    method: null,
    payer: null,
    receipt: null,
  });
  const mastercard = row({
    id: "d".repeat(24),
    name: "Sami",
    method: {
      provider: "card",
      brand: "MASTERCARD",
      label: "Mastercard •••• 4444",
    },
    payer: { type: "parent", name: "Yusuf Odeh" },
    receipt: { number: "TK-2026-000007", paidAt: "2026-10-01T09:00:00.000Z", refunded: true },
  });
  const trial = row({
    id: "e".repeat(24),
    name: "Dana",
    state: "trialing",
    paymentStartedAt: null,
    method: { provider: "paypal", brand: null, label: "da•••@example.com" },
    payer: { type: "parent", name: "Dana" },
    receipt: null,
  });
  await openSubscriptions(page, () => ({
    json: { ...full, items: [row(), free, incomplete, mastercard, trial] },
  }));
  const main = page.locator("main");
  await expect(main.getByText("8,718 accounts · 3,078 on a plan")).toBeVisible();
  await expect(main.locator("dl > div")).toHaveText([
    "Free5,640 accounts",
    "Starter1,420 accounts",
    "Family1,236 accounts",
    "Family+400 accounts",
    "Custom22 accounts",
  ]);
  const paid = main.getByRole("row", { name: /Huda/ });
  // Still the 13th in UTC
  await expect(paid).toContainText("14 Feb 2026");
  await expect(paid).toContainText("$19 / month");
  await expect(paid).toContainText("a".repeat(24));
  await expect(paid).toContainText("CardVisa •••• 1234");
  await expect(paid).toContainText("TK-2026-00004214 Nov 2026");
  await expect(paid).not.toContainText("Billed to");
  await expect(main.getByRole("columnheader").nth(3)).toContainText("Payment activated");
  const sami = main.getByRole("row", { name: /Sami/ });
  await expect(sami).toContainText("CardMastercard •••• 4444Billed to Yusuf Odeh");
  await expect(sami).toContainText("1 Oct 2026 · Refunded");
  const dana = main.getByRole("row", { name: /Dana/ });
  await expect(dana).toContainText("After the free trial");
  await expect(dana).toContainText("PayPalda•••@example.com");
  const lina = main.getByRole("row", { name: /Lina/ });
  await expect(lina).toContainText("$0");
  await expect(lina).toContainText("No payment");
  const rana = main.getByRole("row", { name: /Rana/ });
  await expect(rana).toContainText("Payment overdue");
  await expect(rana).toContainText("No payment yet");
  await expect(rana).toContainText("No receipt");
  await expect(rana.getByText("Unavailable")).toHaveCount(2);
  await expect(rana).not.toContainText("$0");
  await expect(main.getByText("Showing 1–8 of 8,718")).toBeVisible();
  await expect(main.getByRole("button", { name: "Previous" })).toBeDisabled();
  await expect(page.locator("aside:visible nav li")).toHaveCount(10);
  await expect(main.getByText(/child/i)).toHaveCount(0);
});

test("keeps the type and page in the address, and the search out of it", async ({ page }) => {
  const addresses: string[] = [];
  page.on("request", (r) => addresses.push(r.url()));
  const sent = await openSubscriptions(page, ({ search, type }) => ({
    json: search === "Maya" ? { ...full, items: [], total: 0, pages: 0 } : { ...full, type },
  }));
  const main = page.locator("main");
  await main.getByRole("button", { name: "2", exact: true }).click();
  await expect(page).toHaveURL(/\?page=2$/);
  await main.getByRole("combobox", { name: "Account type" }).selectOption("family_plus");
  await expect(page).toHaveURL(/\?type=family_plus$/);
  await expect(main.getByText("8,718 of 8,718 accounts match")).toBeVisible();
  await page.reload();
  await expect(main.getByRole("combobox", { name: "Account type" })).toHaveValue("family_plus");
  expect(sent.at(-1)).toEqual({ page: 1, limit: 8, type: "family_plus" });

  await main.getByRole("searchbox").pressSequentially("Maya");
  await expect(main.getByText("No subscriptions match these filters")).toBeVisible();
  await expect(main.getByText("0 of 8,718 accounts match")).toBeVisible();
  await expect(main.locator("dl, table, nav")).toHaveCount(0);
  // One request for the whole word, not one for each letter
  expect(sent.filter((body) => body.search).map((body) => body.search)).toEqual(["Maya"]);
  expect(addresses.some((url) => url.includes("Maya"))).toBe(false);
  expect(page.url()).not.toContain("Maya");

  await main.getByRole("button", { name: "Clear filters" }).click();
  await expect(main.getByRole("searchbox")).toHaveValue("");
  await expect(main.getByText("8,718 accounts · 3,078 on a plan")).toBeVisible();
  await page.goBack();
  await expect(main.getByRole("combobox", { name: "Account type" })).toHaveValue("family_plus");
  await main.getByRole("button", { name: "Remove filter: Family+" }).click();
  await expect(page).toHaveURL(/subscriptions$/);
});

test("shows no numbers before they are known, and none after a failure", async ({ page }) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  let answer: Reply = { status: 503, json: {}, wait: gate };
  const sent = await openSubscriptions(page, () => answer, { at: "?type=family&page=3" });
  const main = page.locator("main");
  await expect(main.getByText("Loading…")).toBeVisible();
  await expect(main.locator("dl dd").first()).toHaveText("—");
  await expect(main.getByText(/account/).filter({ hasText: /\d/ })).toHaveCount(0);
  release();
  await expect(main.getByText("Couldn’t load subscriptions")).toBeVisible();
  await expect(main.locator("dl")).toHaveCount(0);
  await expect(main.getByRole("columnheader")).toHaveCount(8);
  await expect(main.locator("tbody tr, nav")).toHaveCount(0);
  await expect(main.getByText(/status/)).toHaveCount(0);
  answer = { json: full };
  await main.getByRole("button", { name: "Try again" }).click();
  await expect(main.getByRole("row", { name: /Huda/ })).toBeVisible();
  expect(sent.at(-1)).toEqual({ page: 3, limit: 8, type: "family" });
});

test("only the latest filter changes the page, and a lost page goes to the last one", async ({
  page,
}) => {
  let release = () => {};
  const slow = new Promise<void>((resolve) => (release = resolve));
  await openSubscriptions(
    page,
    ({ type, page: at }) =>
      type === "starter"
        ? { json: { ...full, items: [row({ name: "Too late" })] }, wait: slow }
        : type === "custom"
          ? {
              json: {
                ...full,
                items: at > 2 ? [] : [row({ name: "Last one" })],
                total: 9,
                pages: 2,
              },
            }
          : { json: full },
    { at: "?type=custom&page=7" },
  );
  const main = page.locator("main");
  await expect(main.getByRole("row", { name: /Last one/ })).toBeVisible();
  await expect(page).toHaveURL(/type=custom&page=2$/);
  await expect(main.getByRole("button", { name: "Next" })).toBeDisabled();
  await main.getByRole("combobox", { name: "Account type" }).selectOption("starter");
  await main.getByRole("combobox", { name: "Account type" }).selectOption("free");
  await expect(main.getByRole("row", { name: /Lina/ })).toBeVisible();
  release();
  await page.waitForTimeout(300);
  await expect(main.getByText("Too late")).toHaveCount(0);
});

test("has another message when nobody signed up yet", async ({ page }) => {
  const none = {
    accounts: 0,
    onPlan: 0,
    types: { free: 0, starter: 0, family: 0, family_plus: 0, custom: 0 },
  };
  await openSubscriptions(page, () => ({
    json: { ...full, totals: none, items: [], total: 0, pages: 0 },
  }));
  await expect(page.getByText("No accounts yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Clear filters" })).toHaveCount(0);
});

test("tells staff of another role, and asks for nothing", async ({ page }) => {
  for (const role of ["content_admin", "reviewer"]) {
    const sent = await openSubscriptions(page, () => ({ json: full }), { role });
    await expect(page.getByText("Only Platform Admins can see subscriptions")).toBeVisible();
    const name = role === "reviewer" ? "Review Admin" : "Content Admin";
    await expect(page.getByText(`Your role is ${name}.`, { exact: false })).toBeVisible();
    await expect(page.locator("aside:visible nav a")).toHaveCount(1);
    expect(sent).toEqual([]);
    await page.evaluate(() => localStorage.clear());
  }
});

test("fits a tablet in Arabic and the dark theme", async ({ page }) => {
  await openSubscriptions(page, () => ({ json: full }), { locale: "ar" });
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.getByRole("button", { name: "الوضع الداكن" }).first().click();
  const main = page.locator("main");
  await expect(main.getByText("8,718 حسابًا · 3,078 حسابًا لديه خطة")).toBeVisible();
  await expect(main.getByRole("row", { name: /Huda/ })).toContainText("19 $");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
