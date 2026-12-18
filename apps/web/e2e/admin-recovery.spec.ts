import { expect, test, type Page } from "@playwright/test";

// Account recovery with a mocked API: the API's own tests cover the rules
// (apps/api/tests/api/account-recovery.test.js).
const id = "a".repeat(24);
const parent = {
  id,
  name: "Huda Khalil",
  email: "huda@example.org",
  role: "parent",
  status: "active",
};
const proof = {
  verifiedAt: null as string | null,
  remainingMs: null as number | null,
  resendMs: 0,
  sendsLeft: 5,
  attemptsLeft: 3,
};
const checks = (matched: string[], phone: boolean) =>
  ["name", "child", "phone", "school"].map((key) => ({
    key,
    available: key !== "school" && (key !== "phone" || phone),
    matched: matched.includes(key),
  }));
const recovery = (change: object = {}, matched: string[] = [], phone = true) => ({
  id: "b".repeat(24),
  reference: "RC-0007",
  version: 1,
  status: "active",
  source: "phone",
  reason: "lost_email",
  openedAt: "2026-12-06T09:50:00.000Z",
  pausedUntil: null,
  account: { id, name: parent.name, email: parent.email, children: 2 },
  flag: null,
  identity: { required: 3, matched: matched.length, checks: checks(matched, phone) },
  sms: { ...proof, available: phone, ending: phone ? "41" : null },
  newEmail: null as string | null,
  email: { ...proof, attemptsLeft: 5 },
  result: null as object | null,
  ...change,
});
const all = ["name", "child", "phone"];
let current: ReturnType<typeof recovery> | null;

async function openRecovery(page: Page, locale = "en") {
  await page.route("**/api/v1/auth/login", (r) =>
    r.fulfill({
      json: { status: "success", token: "t", user: { id: "admin", role: "platform_admin" } },
    }),
  );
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
        pausedUntil: null,
        smsAvailable: current?.sms.available ?? false,
        case: current,
      },
    }),
  );
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("admin");
  await page.locator("main form button, form button").first().click();
  await page.locator('aside:visible a[href$="/admin/users"]').click();
  await page
    .locator("main")
    .getByRole("button", { name: new RegExp(parent.email) })
    .click();
  await page
    .locator("main")
    .getByRole("button", { name: locale === "en" ? "Recover account" : "استعادة الحساب" })
    .click();
}

test("starts a case and stays blocked without a phone on file", async ({ page }) => {
  current = null;
  await page.route("**/api/v1/admin/recovery", (r) => {
    expect(r.request().postDataJSON()).toEqual({
      userId: id,
      source: "phone",
      reason: "lost_email",
    });
    current = recovery({}, ["name", "child"], false);
    return r.fulfill({ status: 201, json: { case: current } });
  });
  await openRecovery(page);
  const main = page.locator("main");
  await expect(main.getByText("Recovery can’t be completed yet")).toBeVisible();
  await main.getByRole("combobox", { name: "Reason" }).selectOption("lost_email");
  await main.getByRole("button", { name: "Start recovery" }).click();
  await expect(main.getByText("No verified phone number is on file.")).toBeVisible();
  await expect(main.getByRole("checkbox", { name: /Phone number/ })).toBeDisabled();
  await expect(main.getByRole("checkbox", { name: /School/ })).toBeDisabled();
  await expect(main.getByRole("button", { name: "Continue" })).toBeDisabled();
  expect(page.url()).not.toContain(id);
});

test("shows attempts, then the pause and the flag after the last wrong code", async ({ page }) => {
  const sms = { ...proof, available: true, ending: "41", remainingMs: 252000 };
  current = recovery({ sms }, all);
  let tries = 3;
  await page.route("**/api/v1/admin/recovery/*/sms/verify", (r) => {
    tries -= 1;
    current = recovery(
      tries
        ? { sms: { ...sms, attemptsLeft: tries } }
        : {
            status: "verification_failed",
            pausedUntil: "2026-12-07T09:50:00.000Z",
            flag: { id: "c".repeat(24), reference: "SF-1", status: "open" },
          },
      all,
    );
    return r.fulfill({ json: { verified: false, case: current } });
  });
  await openRecovery(page);
  const main = page.locator("main");
  await expect(main.getByText(/expires in 4:1\d/)).toBeVisible();
  for (const left of [2, 1]) {
    await main.getByLabel("Code the caller reads back to you").fill("١٢ 34");
    await main.getByRole("button", { name: "Check code" }).click();
    await expect(main.getByRole("alert")).toContainText("Attempts left: " + left);
  }
  await main.getByLabel("Code the caller reads back to you").fill("1234");
  await main.getByRole("button", { name: "Check code" }).click();
  await expect(main.getByText("Verification failed")).toBeVisible();
  await expect(main.getByRole("link", { name: "View flag" })).toBeVisible();
  await expect(main.getByRole("button", { name: "Close case" })).toBeVisible();
});

test("reviews, confirms with the password and reports a failed reset email", async ({ page }) => {
  const verifiedAt = "2026-12-06T10:00:00.000Z";
  const ready = {
    sms: { ...proof, available: true, ending: "41", verifiedAt },
    email: { ...proof, verifiedAt },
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
