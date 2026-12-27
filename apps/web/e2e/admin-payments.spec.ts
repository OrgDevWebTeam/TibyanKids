import { expect, test, type Page } from "./test";
import { openSignedIn } from "./admin-session";

// Where the parents' money goes, in Settings, with a mocked API. The rules are tested in
// apps/api/tests/features/admin/admin-payments.test.js.
const ID = "A".repeat(40);
const SECRET = "S".repeat(40);
const OFF = {
  version: 0,
  mode: "off",
  modes: ["off", "live"],
  clientId: null,
  hasSecret: false,
  hasWebhook: false,
  cards: false,
  savedMethods: 0,
};

async function open(page: Page, account: object = OFF, locale = "en", refused?: string) {
  const sent: { path: string; body: Record<string, unknown> }[] = [];
  await page.route("**/api/v1/**", (r) => r.fulfill({ status: 503, json: {} }));
  await page.route("**/api/v1/admin/settings", (r) =>
    r.fulfill({ json: { version: 0, settings: SETTINGS } }),
  );
  await page.route("**/api/v1/admin/reauthentication", (r) =>
    r.fulfill({ json: { confirmationId: "one-time", remainingMs: 60000 } }),
  );
  await page.route(/\/api\/v1\/admin\/payments(\/check)?$/, (r) => {
    const request = r.request();
    if (request.method() === "GET") return r.fulfill({ json: account });
    const body = request.postDataJSON() as Record<string, unknown>;
    const check = request.url().endsWith("/check");
    sent.push({ path: check ? "check" : "save", body });
    if (refused) return r.fulfill({ status: 400, json: { error: refused } });
    const { mode, clientId, clientSecret, cards, company, bankAdded } = body;
    return r.fulfill({
      json: check
        ? {}
        : {
            ...OFF,
            version: 1,
            mode,
            clientId,
            cards,
            company,
            bankAdded,
            hasSecret: Boolean(clientSecret),
          },
    });
  });
  await openSignedIn(page, `/${locale}/admin/settings`, "admin", "platform_admin");
  return sent;
}
const setting = (value: unknown, options?: unknown[]) => ({
  value,
  options,
  risk: false,
  state: "active",
});
const SETTINGS = {
  timeZone: setting("UTC", ["UTC"]),
  supportEmail: setting(null),
  instagramUrl: setting(null),
  youtubeUrl: setting(null),
  facebookUrl: setting(null),
  whatsappNumber: setting(null),
  defaultLanguage: setting("ar", ["ar", "en"]),
  parentConsent: setting(true),
  childDataReason: setting(false),
  auditRetentionDays: setting(null),
  inactiveChildMonths: setting(null, [12]),
  adminTwoStep: setting(false),
  adminIdleMinutes: setting(30, [30]),
  reauthMinutes: setting(5, [5]),
  siteAddress: setting("https://staging.tibyan.io"),
  googleClientId: setting(null),
  childSessionMinutes: setting(60),
  trialDays: setting(0),
  lessonMinutes: setting(45),
  reviewSamplePercent: setting(10),
  apiRateLimit: setting(2000),
  authRateLimit: setting(20),
  uploadRateLimit: setting(60),
};
const area = (page: Page, name = "Payments") => page.getByRole("region", { name, exact: true });

test("turns real payments on with the company's keys, after PayPal knows them", async ({
  page,
}) => {
  const sent = await open(page);
  const payments = area(page);
  await expect(payments.getByText(/Payments are off/)).toBeVisible();
  await payments.getByRole("combobox", { name: "Payments" }).selectOption("live");
  const save = payments.getByRole("button", { name: "Save payment settings" });
  await save.click();
  await expect(payments.getByText("This is needed.")).toHaveCount(2);
  await payments.getByLabel("Client ID").fill(ID);
  await payments.getByLabel("Secret", { exact: true }).fill(SECRET);
  await save.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/parents pay real money/)).toBeVisible();
  await expect(dialog.getByText(SECRET)).toHaveCount(0);
  await dialog.getByLabel("Your password").fill("secret");
  await dialog.getByRole("button", { name: "Confirm and apply" }).click();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(payments.getByText(/Real payments are on/)).toBeVisible();
  await expect(payments.getByLabel("Secret", { exact: true })).toHaveValue("");
  await expect(payments.getByText(/A secret is saved/)).toBeVisible();
  expect(sent.map(({ path }) => path)).toEqual(["check", "save"]);
  expect(sent[1]!.body).toMatchObject({ mode: "live", clientId: ID, clientSecret: SECRET });
});

test("shows everything the company fills in, also while payments are off", async ({ page }) => {
  const sent = await open(page);
  const payments = area(page);
  const step = (name: string) => payments.getByRole("region", { name, exact: true });
  for (const name of ["Company details", "Bank account (IBAN)", "PayPal keys", "Turn payments on"])
    await expect(step(name).getByText("To do", { exact: true })).toBeVisible();
  await expect(payments.getByLabel("Client ID")).toBeVisible();
  // The IBAN goes into PayPal: there is no field for it that would do nothing
  await expect(step("Bank account (IBAN)").getByRole("textbox")).toHaveCount(0);
  await expect(payments.getByRole("link", { name: "Open PayPal to add the IBAN" })).toBeVisible();

  await payments.getByLabel("Company’s legal name").fill("Noor Learning LLC");
  await payments.getByLabel("Address", { exact: true }).fill("1 Main Street");
  await payments.getByLabel("Email for questions about payments").fill("nobody");
  await payments.getByLabel("The company’s IBAN is added in PayPal").check();
  const save = payments.getByRole("button", { name: "Save payment settings" });
  await save.click();
  await expect(payments.getByText("This isn’t an email address.")).toBeVisible();
  await payments.getByLabel("Email for questions about payments").fill("pay@noor.test");
  await save.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Your password").fill("secret");
  await dialog.getByRole("button", { name: "Confirm and apply" }).click();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(step("Company details").getByText("Done", { exact: true })).toBeVisible();
  await expect(step("Bank account (IBAN)").getByText("Done", { exact: true })).toBeVisible();
  expect(sent.at(-1)!.body).toMatchObject({
    mode: "off",
    bankAdded: true,
    company: { name: "Noor Learning LLC", taxNumber: null, email: "pay@noor.test" },
  });
});

test("says when PayPal does not know the keys, and asks for no password", async ({ page }) => {
  await open(page, OFF, "en", "paypal_refused");
  const payments = area(page);
  await payments.getByRole("combobox", { name: "Payments" }).selectOption("live");
  await payments.getByLabel("Client ID").fill(ID);
  await payments.getByLabel("Secret", { exact: true }).fill(SECRET);
  await payments.getByRole("button", { name: "Save payment settings" }).click();
  await expect(payments.getByText(/PayPal doesn’t know these keys/)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("says when PayPal does not allow saving payment methods, or cards", async ({ page }) => {
  for (const [code, text] of [
    ["vault_off", /doesn’t let this account save/],
    ["cards_refused", /hasn’t approved this account for card payments/],
  ] as const) {
    await open(page, { ...OFF, clientId: ID, hasSecret: true }, "en", code);
    const payments = area(page);
    await payments.getByRole("combobox", { name: "Payments" }).selectOption("live");
    await payments.getByRole("button", { name: "Save payment settings" }).click();
    await expect(payments.getByText(text)).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
});

test("a test server has no real payments, and warns about saved cards", async ({ page }) => {
  await open(page, {
    ...OFF,
    mode: "mock",
    modes: ["off", "mock", "sandbox"],
    savedMethods: 2,
  });
  const payments = area(page);
  await expect(payments.getByText(/This is a developer’s computer/)).toBeVisible();
  const mode = payments.getByRole("combobox", { name: "Payments" });
  await expect(mode.getByRole("option", { name: "Real payments" })).toHaveCount(0);
  await mode.selectOption("sandbox");
  await expect(payments.getByText(/2 families saved a card/)).toBeVisible();
});

test("lets staging take real money, and says that cards are really charged", async ({ page }) => {
  await open(page, { ...OFF, modes: ["off", "sandbox", "live"] });
  const payments = area(page);
  await expect(payments.getByText(/This is the staging site/)).toBeVisible();
  const mode = payments.getByRole("combobox", { name: "Payments" });
  await mode.selectOption("sandbox");
  await payments.getByText("How to get the keys").click();
  await expect(payments.getByText(/switch to Sandbox/)).toBeVisible();
  await mode.selectOption("live");
  await expect(payments.getByText(/switch to Live/)).toBeVisible();
  await expect(payments.getByText(/every card used here is really charged/)).toBeVisible();
});

test("fits a phone in Arabic", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await open(page, OFF, "ar");
  await area(page, "المدفوعات").getByRole("combobox").selectOption("live");
  await expect(page.getByText("كيف تحصل على المفاتيح")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
