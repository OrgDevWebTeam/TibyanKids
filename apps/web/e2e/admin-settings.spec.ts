import { expect, test, type Page } from "./test";
import { openSignedIn } from "./admin-session";

// The platform's settings with a mocked API. The rules themselves are tested in
// apps/api/tests/features/admin/admin-settings.test.js.
type Value = string | number | boolean | null;
const setting = (value: Value, more: object = {}) => ({
  value,
  risk: false,
  state: "active",
  ...more,
});
const risk = { risk: true };
const start = () => ({
  version: 3,
  settings: {
    timeZone: setting("UTC", { options: ["Asia/Amman", "UTC"] }),
    supportEmail: setting("help@school.org"),
    instagramUrl: setting(null),
    youtubeUrl: setting(null),
    facebookUrl: setting(null),
    whatsappNumber: setting(null),
    defaultLanguage: setting("ar", { options: ["ar", "en"] }),
    parentConsent: setting(true, { ...risk, state: "locked" }),
    childDataReason: setting(false, risk),
    auditRetentionDays: setting(365, { ...risk, state: "saved_only", min: 30, max: 3650 }),
    inactiveChildMonths: setting(null, { ...risk, state: "saved_only", options: [12, 24] }),
    adminTwoStep: setting(false, risk),
    adminIdleMinutes: setting(30, { ...risk, options: [15, 30, 60] }),
    reauthMinutes: setting(5, { ...risk, options: [5, 10] }),
    siteAddress: setting("https://staging.tibyan.io", risk),
    googleClientId: setting(null, risk),
    childSessionMinutes: setting(60, { min: 5, max: 1440 }),
    trialDays: setting(0, { ...risk, min: 0, max: 90 }),
    lessonMinutes: setting(45, { min: 15, max: 60 }),
    reviewSamplePercent: setting(10, { min: 0, max: 100 }),
    apiRateLimit: setting(2000, { ...risk, min: 300, max: 20000 }),
    authRateLimit: setting(20, { ...risk, min: 10, max: 200 }),
    uploadRateLimit: setting(60, { ...risk, min: 10, max: 500 }),
  } as Record<string, ReturnType<typeof setting>>,
});
type Body = { version: number; changes: Record<string, { from: Value; to: Value }> };

async function openSettings(page: Page, role = "platform_admin", locale = "en") {
  let now = start();
  const sent: Body[] = [];
  const answers: { status: number; json: object }[] = [];
  // Nothing reaches a real API, which would refuse the token and sign the page out
  await page.route("**/api/v1/**", (r) => r.fulfill({ status: 503, json: {} }));
  await page.route("**/api/v1/admin/shell", (r) =>
    r.fulfill({ json: { openReports: 0, newReports: 0, unread: 0, openFlags: 0 } }),
  );
  await page.route("**/api/v1/admin/dashboard?**", (r) => r.fulfill({ status: 503, json: {} }));
  await page.route("**/api/v1/health", (r) => r.fulfill({ json: { status: "ok" } }));
  await page.route("**/api/v1/admin/settings", (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: now });
    const body = r.request().postDataJSON() as Body;
    sent.push(body);
    const refused = answers.shift();
    if (refused) return r.fulfill(refused);
    now = structuredClone(now);
    now.version += 1;
    for (const [key, { to }] of Object.entries(body.changes)) now.settings[key]!.value = to;
    const events = Object.keys(body.changes).map((key, i) => ({
      setting: key,
      auditId: String(i + 1).repeat(24),
    }));
    return r.fulfill({ json: { ...now, events } });
  });
  await openSignedIn(page, `/${locale}/admin/settings`, "admin", role);
  return { sent, answers, replace: (next: typeof now) => (now = next) };
}

test("counts changes, discards them and saves low-risk ones without a password", async ({
  page,
}) => {
  const { sent } = await openSettings(page);
  const main = page.locator("main");
  const save = main.getByRole("button", { name: "Save changes" });
  await expect(main.getByText("All changes saved")).toBeVisible();
  await expect(save).toBeDisabled();
  await expect(main.getByRole("switch", { name: /Parent consent/ })).toBeDisabled();
  await expect(main.getByRole("switch", { name: /Parent consent/ })).toBeChecked();
  await expect(main.getByRole("switch", { name: /2-step/ })).toBeDisabled();
  await expect(main.getByRole("switch", { name: /2-step/ })).not.toBeChecked();
  await expect(main.getByText(/Saved only/)).toHaveCount(2);

  await main.getByLabel("Time zone").selectOption("Asia/Amman");
  await main.getByLabel("Sign admins out after inactivity").selectOption("60");
  await expect(main.getByText("2 unsaved changes · 1 needs re-authentication")).toBeVisible();
  await main.getByLabel("Sign admins out after inactivity").selectOption("30");
  await expect(main.getByText("1 unsaved change", { exact: true })).toBeVisible();
  await main.getByRole("button", { name: "Discard" }).click();
  await expect(main.getByLabel("Time zone")).toHaveValue("UTC");

  await main.getByLabel("Time zone").selectOption("Asia/Amman");
  await save.click();
  await expect(main.getByText("Settings saved")).toBeVisible();
  await expect(main.getByText("1 change was saved and logged as")).toBeVisible();
  await expect(main.getByText("All changes saved")).toBeVisible();
  expect(sent).toEqual([{ version: 3, changes: { timeZone: { from: "UTC", to: "Asia/Amman" } } }]);
});

test("saves the accounts and the WhatsApp number for the landing page", async ({ page }) => {
  const { sent } = await openSettings(page);
  const main = page.locator("main");
  const save = main.getByRole("button", { name: "Save changes" });
  await main.getByLabel("Instagram link").fill("tibyan");
  await main.getByLabel("WhatsApp number").fill("0790000000");
  await expect(main.getByLabel("Instagram link")).toHaveAccessibleDescription(
    "Enter the full link to the account, like https://instagram.com/name",
  );
  await expect(main.getByLabel("WhatsApp number")).toHaveAccessibleDescription(/country code/);
  await expect(save).toBeDisabled();

  await main.getByLabel("Instagram link").fill("https://instagram.com/tibyan.test");
  await main.getByLabel("WhatsApp number").fill("+1 202-555-0100");
  await save.click();
  await expect(main.getByText("Settings saved")).toBeVisible();
  await expect(main.getByLabel("WhatsApp number")).toHaveValue("+12025550100");
  await main.getByLabel("Instagram link").fill("");
  await save.click();
  await expect(main.getByText("1 change was saved and logged as")).toBeVisible();
  expect(sent.map(({ changes }) => changes)).toEqual([
    {
      instagramUrl: { from: null, to: "https://instagram.com/tibyan.test" },
      whatsappNumber: { from: null, to: "+12025550100" },
    },
    { instagramUrl: { from: "https://instagram.com/tibyan.test", to: null } },
  ]);
});

test("explains wrong values and does not save them", async ({ page }) => {
  const { sent } = await openSettings(page);
  const main = page.locator("main");
  await main.getByLabel("Support email").fill("support@childworld");
  await main.getByLabel(/Keep audit/).fill("0");
  await expect(main.getByText("2 settings need fixing before you can save")).toBeVisible();
  await expect(main.getByLabel("Support email")).toHaveAccessibleDescription(
    /Enter a full email address, like help@school.org/,
  );
  await expect(main.getByLabel(/Keep audit/)).toHaveAccessibleDescription(
    /Keep records for at least 30 days/,
  );
  await expect(main.getByRole("button", { name: "Save changes" })).toBeDisabled();
  await main.getByRole("button", { name: "Discard" }).click();
  await expect(main.getByLabel(/Keep audit/)).toHaveValue("365");
  expect(sent).toEqual([]);
});

test("confirms the exact high-risk changes, and cancelling keeps them", async ({ page }) => {
  const { sent, answers } = await openSettings(page);
  await page.route("**/admin/reauthentication", (r) =>
    r.fulfill({ json: { confirmationId: "context", remainingMs: 300000 } }),
  );
  const main = page.locator("main");
  const dialog = page.getByRole("dialog");
  await main.getByRole("switch", { name: /Ask for a reason/ }).click();
  await main.getByLabel("Sign admins out after inactivity").selectOption("60");
  await main.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog).toContainText("Save 2 high-risk settings");
  await expect(dialog).toContainText("Ask for a reason to open child data: Off → On");
  await expect(dialog).toContainText("30 minutes → 60 minutes");
  await expect(dialog).toContainText("Admins stay signed in longer");
  await expect(dialog).not.toContainText("confirmation stays open longer");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(main.getByText("2 unsaved changes · 2 need re-authentication")).toBeVisible();
  expect(sent).toEqual([]);

  await main.getByRole("button", { name: "Save changes" }).click();
  answers.push({
    status: 403,
    json: { error: "wrong_password", remaining: 9, lockSeconds: 900 },
  });
  for (const word of ["wrong", "right"]) {
    await dialog.locator("input[type=password]").fill(word);
    await dialog.getByRole("button", { name: "Confirm and apply" }).click();
    if (word === "wrong") await expect(dialog.getByRole("alert").last()).toContainText("9");
  }
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(main.getByText("2 changes were saved and logged as")).toBeVisible();
  expect(sent.at(-1)).toEqual({
    version: 3,
    changes: { childDataReason: { from: false, to: true }, adminIdleMinutes: { from: 30, to: 60 } },
    confirmationId: "context",
    password: "right",
  });
});

test("keeps the entered values when another admin saved first, and warns before leaving", async ({
  page,
}) => {
  const { sent, answers, replace } = await openSettings(page);
  const main = page.locator("main");
  await main.getByLabel("Default language").selectOption("en");
  const latest = start();
  latest.version = 4;
  latest.settings.timeZone!.value = "Asia/Amman";
  replace(latest);
  answers.push({ status: 409, json: { error: "stale" } });
  await main.getByRole("button", { name: "Save changes" }).click();
  await expect(main.getByText(/Another admin changed the settings/)).toBeVisible();
  await expect(main.getByLabel("Time zone")).toHaveValue("Asia/Amman");
  await expect(main.getByLabel("Default language")).toHaveValue("en");

  await page.locator("aside:visible").getByRole("link", { name: "Reports" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("You have 1 unsaved change.");
  await dialog.getByRole("button", { name: "Stay" }).click();
  await expect(page).toHaveURL(/admin\/settings/);
  await main.getByRole("button", { name: "Save changes" }).click();
  await expect(main.getByText("Settings saved")).toBeVisible();
  expect(sent.map((body) => body.version)).toEqual([3, 4]);
});

const reauth = (page: Page) =>
  page.route("**/admin/reauthentication", (r) =>
    r.fulfill({ json: { confirmationId: "context", remainingMs: 300000 } }),
  );
async function confirmIt(page: Page) {
  const dialog = page.getByRole("dialog");
  await dialog.locator("input[type=password]").fill("right");
  await dialog.getByRole("button", { name: "Confirm and apply" }).click();
  return dialog;
}

test("turns 2-step verification on only after a code arrived", async ({ page }) => {
  const { sent } = await openSettings(page);
  await reauth(page);
  let confirmed = false;
  await page.route("**/api/v1/admin/two-step", (r) =>
    r.fulfill({ json: { email: "admin@tibyan.io", confirmed, unreachable: 1 } }),
  );
  await page.route("**/api/v1/admin/two-step/code", (r) => r.fulfill({ json: { sent: true } }));
  await page.route("**/api/v1/admin/two-step/confirm", (r) => {
    confirmed = (r.request().postDataJSON() as { code: string }).code === "123456";
    return confirmed
      ? r.fulfill({ json: { confirmed } })
      : r.fulfill({ status: 400, json: { error: "wrong_code", attemptsLeft: 4 } });
  });
  await page.reload();
  const main = page.locator("main");
  const toggle = main.getByRole("switch", { name: /2-step/ });
  await expect(main.getByText("confirm that codes reach you")).toBeVisible();
  await expect(main.getByText(/1 other admin has a test address/)).toBeVisible();
  await expect(toggle).toBeDisabled();
  await main.getByRole("button", { name: "Email me a code" }).click();
  await main.getByLabel("Six-digit code").fill("000000");
  await main.getByRole("button", { name: "Confirm code" }).click();
  await expect(main.getByText("That code is incorrect")).toBeVisible();
  await main.getByLabel("Six-digit code").fill("123456");
  await main.getByRole("button", { name: "Confirm code" }).click();
  await expect(main.getByText(/Sign-in codes reach you at/)).toBeVisible();
  await toggle.click();
  await main.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("dialog")).toContainText("every admin needs the code");
  const dialog = await confirmIt(page);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(toggle).toBeChecked();
  expect(sent.at(-1)!.changes).toEqual({ adminTwoStep: { from: false, to: true } });
});

test("saves the values that used to be on the server, and lists what is missing", async ({
  page,
}) => {
  const { sent } = await openSettings(page);
  await reauth(page);
  await page.route("**/admin/settings/readiness", (r) =>
    r.fulfill({
      json: {
        environment: "staging",
        checks: [
          { key: "payments", ok: false, where: "settings" },
          { key: "recordings", ok: true, where: "server", variable: "AUDIO_ENCRYPTION_KEY" },
        ],
      },
    }),
  );
  await page.reload();
  const main = page.locator("main");
  await expect(main.getByText("This server runs as: Staging")).toBeVisible();
  await expect(main.getByText("AUDIO_ENCRYPTION_KEY")).toBeVisible();
  await main.getByLabel("Free trial (days)").fill("91");
  await main.getByLabel("Site address").fill("https://tibyan.io/en");
  await expect(main.getByText("Enter a whole number from 0 to 90")).toBeVisible();
  await expect(main.getByText(/Enter only the site’s address/)).toBeVisible();
  await expect(main.getByRole("button", { name: "Save changes" })).toBeDisabled();
  await main.getByLabel("Free trial (days)").fill("7");
  await main.getByLabel("Site address").fill("https://tibyan.io/");
  await main.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("dialog")).toContainText("Free trial (days): 0 days → 7 days");
  await confirmIt(page);
  await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
  expect(sent.at(-1)!.changes).toEqual({
    trialDays: { from: 0, to: 7 },
    siteAddress: { from: "https://staging.tibyan.io", to: "https://tibyan.io" },
  });
});

test("saves the email account with the password, and forgets the key", async ({ page }) => {
  await openSettings(page);
  await reauth(page);
  let mail: object = { from: null, source: "none", hasKey: false };
  const bodies: object[] = [];
  let refuse = true;
  await page.route("**/admin/settings/email", (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: mail });
    bodies.push(r.request().postDataJSON() as object);
    if (refuse) return r.fulfill({ status: 400, json: { error: "email_refused" } });
    mail = { from: "noreply@tibyan.io", source: "saved", hasKey: true };
    return r.fulfill({ json: mail });
  });
  await page.reload();
  const main = page.locator("main");
  await expect(main.getByText("No email leaves the server yet")).toBeVisible();
  await main.getByLabel("Address emails are sent from").fill("noreply@tibyan.io");
  await main.getByLabel("Resend API key").fill("wrong");
  await main.getByRole("button", { name: "Save email account" }).click();
  await expect(main.getByText("A Resend key starts with re_")).toBeVisible();
  await main.getByLabel("Resend API key").fill("re_synthetic_key");
  await main.getByRole("button", { name: "Save email account" }).click();
  const dialog = await confirmIt(page);
  await expect(dialog).toContainText("Resend didn’t accept this");
  await expect(dialog).not.toContainText("re_synthetic_key");
  await dialog.getByRole("button", { name: "Done" }).click();

  refuse = false;
  await main.getByRole("button", { name: "Save email account" }).click();
  await confirmIt(page);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(main.getByText("Real emails are on, with the account below.")).toBeVisible();
  await expect(main.getByLabel("Resend API key")).toHaveValue("");
  expect(bodies.at(-1)).toEqual({
    version: 3,
    from: "noreply@tibyan.io",
    apiKey: "re_synthetic_key",
    confirmationId: "context",
    password: "right",
  });
});

test("moves between the sections with the keyboard", async ({ page }) => {
  await openSettings(page);
  const main = page.locator("main");
  const button = main.getByRole("button", { name: "Admin security" });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(button).toHaveAttribute("aria-current", "true");
  await expect(main.getByRole("heading", { name: "Admin security" })).toBeFocused();
});

for (const [role, name] of [
  ["content_admin", "Content Admin"],
  ["reviewer", "Review Admin"],
  ["teacher", "Teacher"],
] as const)
  test(`tells a ${name} who can change settings, and reads none`, async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (r) => r.url().includes("/api/v1/admin/") && asked.push(r.url()));
    await openSettings(page, role);
    const main = page.locator("main");
    await expect(main.getByText("Only Platform Admins can change platform settings")).toBeVisible();
    await expect(main.getByText(`Your role is ${name}.`, { exact: false })).toBeVisible();
    await expect(page.locator("aside:visible nav a")).toHaveCount(1);
    expect(asked).toEqual([]);
  });

test("fits a tablet in Arabic and the dark theme, with Arabic number forms", async ({ page }) => {
  await openSettings(page, "platform_admin", "ar");
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.getByRole("button", { name: "الوضع الداكن" }).first().click();
  const main = page.locator("main");
  await main.locator("#setting-timeZone").selectOption("Asia/Amman");
  await main.locator("#setting-reauthMinutes").selectOption("10");
  await expect(main.getByText("تغييران غير محفوظين · واحد يتطلب تأكيد الهوية")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
