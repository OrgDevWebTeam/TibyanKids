import { expect, test, type Page } from "./test";
import { openSignedIn } from "./admin-session";

// Account recovery with a mocked API: the API's own tests cover the rules
// (apps/api/tests/features/accounts/account-recovery.test.js).
const id = "a".repeat(24);
const parent = {
  id,
  name: "Huda Khalil",
  email: "huda@example.org",
  role: "parent",
  status: "active",
};
const all = ["name", "email", "child", "children"];
const checks = (matched: string[], paid: boolean) =>
  [...all, "payment"].map((key) => ({
    key,
    available: key !== "payment" || paid,
    matched: matched.includes(key),
  }));
const recovery = (change: object = {}, matched: string[] = [], { paid = false } = {}) => ({
  id: "b".repeat(24),
  reference: "RC-0007",
  version: 1,
  status: "active",
  source: "phone",
  reason: "lost_email",
  openedAt: "2026-12-06T09:50:00.000Z",
  account: { id, name: parent.name, email: parent.email, children: null },
  flag: null,
  identity: {
    required: paid ? 5 : 4,
    matched: matched.length,
    checks: checks(matched, paid),
    payment: { receipt: paid, card: paid },
  },
  newEmail: null as string | null,
  result: null as object | null,
  ...change,
});
let current: ReturnType<typeof recovery> | null;

async function openRecovery(page: Page, locale = "en") {
  await page.route("**/api/v1/admin/shell", (r) =>
    r.fulfill({ json: { status: "success", openReports: 0, unread: 0, openFlags: 0 } }),
  );
  await page.route("**/api/v1/admin/dashboard?**", (r) => r.fulfill({ status: 503, json: {} }));
  await page.route("**/api/v1/health", (r) => r.fulfill({ json: { status: "ok" } }));
  await page.route("**/api/v1/admin/users?**", (r) =>
    r.fulfill({
      json: { accounts: 1, total: 1, needAttention: 0, page: 1, pages: 1, users: [parent] },
    }),
  );
  await page.route("**/api/v1/admin/users/*?scope=customers", (r) =>
    r.fulfill({ json: { user: { ...parent, children: 2, joinedAt: "2026-01-01", flags: [] } } }),
  );
  await page.route("**/api/v1/admin/recovery?**", (r) =>
    r.fulfill({
      json: {
        account: { id, name: parent.name, email: parent.email },
        eligible: true,
        case: current,
      },
    }),
  );
  await openSignedIn(page, `/${locale}/admin/users/customers`, "admin", "platform_admin");
  await page
    .locator("main")
    .getByRole("button", { name: new RegExp(parent.email) })
    .click();
  await page
    .locator("main")
    .getByRole("button", { name: locale === "en" ? "Recover account" : "استعادة الحساب" })
    .click();
}

test("starts a case and asks every question the account has an answer for", async ({ page }) => {
  current = null;
  await page.route("**/api/v1/admin/recovery", (r) => {
    expect(r.request().postDataJSON()).toEqual({
      userId: id,
      source: "phone",
      reason: "lost_email",
    });
    current = recovery({}, ["name"], { paid: true });
    return r.fulfill({ status: 201, json: { case: current } });
  });
  await openRecovery(page);
  const main = page.locator("main");
  // Only a lost or hacked email, and the hint to choose one
  await expect(main.getByRole("combobox", { name: "Reason" }).getByRole("option")).toHaveCount(3);
  await main.getByRole("combobox", { name: "Reason" }).selectOption("lost_email");
  await main.getByRole("button", { name: "Start recovery" }).click();
  await expect(main.getByRole("checkbox", { name: /Phone|School/ })).toHaveCount(0);
  await expect(main.getByText("1 / 5 required matches").first()).toBeVisible();
  await expect(main.getByRole("button", { name: "Continue" })).toBeDisabled();

  const sent: object[] = [];
  let matched = ["name"];
  await page.route("**/api/v1/admin/recovery/*/identity", (r) => {
    const body = r.request().postDataJSON() as Record<string, string>;
    delete body.version;
    sent.push(body);
    const right =
      body.count === "2" ||
      body.cardDigits === "1234" ||
      body.email === parent.email ||
      body.childName === "Sara Khalil";
    if (right) matched = [...matched, String(body.check)];
    current = recovery({}, matched, { paid: true });
    return r.fulfill({ json: { matched: right, case: current } });
  });
  const compare = main.getByRole("button", { name: "Compare" });
  // It is a question now, so the page does not show the answer
  await expect(main.getByText(parent.email)).toHaveCount(0);
  await main.getByRole("checkbox", { name: "Registered email address" }).click();
  await main.getByRole("textbox", { name: "Registered email address" }).fill(parent.email);
  await compare.click();
  await main.getByRole("checkbox", { name: "First child’s full name and date of birth" }).click();
  await main.getByLabel("Child’s full name", { exact: true }).fill("Sara Khalil");
  await main.getByLabel("Date of birth", { exact: true }).fill("2017-03-15");
  await compare.click();
  await main.getByRole("checkbox", { name: "Number of children on the account" }).click();
  await main.getByLabel("Number of children", { exact: true }).fill("5");
  await compare.click();
  await expect(main.getByRole("alert")).toHaveText("That doesn’t match the account.");
  await main.getByLabel("Number of children", { exact: true }).fill("2");
  await compare.click();
  await main.getByRole("checkbox", { name: /receipt number and its date/ }).click();
  await main.getByLabel("Receipt number", { exact: true }).fill("TK-2026-000009");
  await main.getByLabel("Date on the receipt").fill("2026-11-04");
  await compare.click();
  await expect(main.getByRole("alert")).toBeVisible();
  await main.getByRole("radio", { name: "Card" }).check();
  await main.getByLabel("Last 4 digits of the card", { exact: true }).fill("1234");
  await compare.click();
  await expect(main.getByText("5 / 5 required matches").first()).toBeVisible();
  await expect(main.getByRole("button", { name: "Continue" })).toBeEnabled();
  expect(sent).toEqual([
    { check: "email", email: parent.email },
    { check: "child", childName: "Sara Khalil", dateOfBirth: "2017-03-15" },
    { check: "children", count: "5" },
    { check: "children", count: "2" },
    { check: "payment", receiptNumber: "TK-2026-000009", paidOn: "2026-11-04" },
    { check: "payment", cardDigits: "1234" },
  ]);
  expect(page.url()).not.toContain(id);
});

test("takes the new email without a code, and leads to the review", async ({ page }) => {
  current = recovery({}, all);
  await page.route("**/api/v1/admin/recovery/*/email", (r) => {
    const { email } = r.request().postDataJSON() as { email: string };
    if (email === "used@example.org")
      return r.fulfill({ status: 409, json: { error: "email_in_use" } });
    expect(r.request().postDataJSON()).toEqual({ version: 1, email: "new@example.org" });
    current = recovery({ newEmail: email }, all);
    return r.fulfill({ json: { case: current } });
  });
  await openRecovery(page);
  const main = page.locator("main");
  const next = main.getByRole("button", { name: "Continue to review" });
  await main.getByLabel("New sign-in email").fill("used@example.org");
  await next.click();
  await expect(main.getByText("This email is already used by another account.")).toBeVisible();
  await main.getByLabel("New sign-in email").fill("new@example.org");
  await next.click();
  await expect(main.getByRole("heading", { name: /Review what will change/ })).toBeVisible();
  await expect(main.getByText("new@example.org").first()).toBeVisible();
  await expect(main.getByText(/code the caller/i)).toHaveCount(0);
});

test("reviews, confirms with the password and reports a failed reset email", async ({ page }) => {
  const verifiedAt = "2026-12-06T10:00:00.000Z";
  const ready = {
    newEmail: "new@example.org",
  };
  current = recovery(ready, all);
  await page.route("**/admin/reauthentication", (r) => {
    expect(r.request().postDataJSON()).toEqual({
      path: "/recovery/" + "b".repeat(24) + "/confirm",
      values: { version: 1, userId: id, email: "new@example.org" },
    });
    return r.fulfill({ json: { confirmationId: "context", remainingMs: 300000 } });
  });
  await page.route("**/api/v1/admin/recovery/*/confirm", (r) => {
    current = recovery(
      {
        status: "completed",
        account: { id, name: parent.name, email: "new@example.org", children: 2 },
        result: {
          auditId: "d".repeat(24),
          at: verifiedAt,
          by: "Rania",
          reset: "failed",
          flagResolved: false,
        },
      },
      all,
    );
    return r.fulfill({ json: { auditId: "d".repeat(24), sessionsRevoked: true, case: current } });
  });
  await openRecovery(page);
  const main = page.locator("main");
  const confirm = main.getByRole("button", { name: "Confirm recovery" });
  await expect(confirm).toBeDisabled();
  await main.getByRole("checkbox").check();
  await confirm.click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("input[type=password]").fill("example");
  await dialog.getByRole("button", { name: "Confirm and apply" }).click();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(main.getByText("Recovery complete")).toBeVisible();
  await expect(main.getByText(/couldn’t be sent/)).toBeVisible();
  await expect(main.getByRole("link", { name: "View audit record" })).toBeVisible();
});

test("fits a tablet in Arabic and the dark theme", async ({ page }) => {
  current = recovery({}, ["name"]);
  await openRecovery(page, "ar");
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.getByRole("button", { name: "الوضع الداكن" }).first().click();
  const main = page.locator("main");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(main.getByRole("heading", { name: "استعادة الحساب", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
