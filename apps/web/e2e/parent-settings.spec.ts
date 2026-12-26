import { test, expect, type Page } from "@playwright/test";

// Parent profile's settings (docs/contracts/parent-settings.md) with synthetic data: the API
// answers are mocked. The clock is fixed on 12 Dec 2026, so an account from 1 Sep 2026 whose
// password never changed reads "Last changed 3 months ago". Unanswered calls get a 404.

const NOW = new Date(Date.UTC(2026, 11, 12, 10, 0));

const PARENT = {
  token: "e2e-parent-token",
  user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
  family: { id: "f00000000000000000000001" },
};

const LAYLA = "c00000000000000000000001";

type Account = {
  name: string;
  email: string;
  country: string | null;
  locale: "en" | "ar";
  timeZone: string;
  joinedAt: string;
  passwordChangedAt: string | null;
  passwordUnset?: true;
  notifications: Record<string, boolean>;
};

/** What the parent's API was sent: each PATCH body, each account DELETE body, each step of an email change, and the token of every call after login. */
type Calls = {
  patches: { path: string; body: unknown }[];
  deletes: unknown[];
  emails: { path: string; body: unknown }[];
  tokens: string[];
};

/** The parent's API: one child with consent, the account and its three changes. */
async function mockParent(page: Page, failWeeklyReport = false, passwordUnset = false) {
  const calls: Calls = { patches: [], deletes: [], emails: [], tokens: [] };
  let newEmail = "";
  const account: Account = {
    name: "Amina Al-Hassan",
    email: "amina@example.com",
    country: null,
    locale: "en",
    timeZone: "Asia/Amman",
    joinedAt: "2026-09-01T09:00:00.000Z",
    passwordChangedAt: null,
    ...(passwordUnset ? { passwordUnset } : {}),
    notifications: {
      dailyReminder: true,
      weeklyReport: true,
      teacherNotes: true,
      productNews: false,
    },
  };
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const answer = () => route.fulfill({ json: { status: "success", account } });
    if (path === "/api/v1/auth/login")
      return route.fulfill({ json: { status: "success", ...PARENT } });
    calls.tokens.push(request.headers().authorization ?? "");
    if (request.method() === "PATCH") calls.patches.push({ path, body: request.postDataJSON() });
    if (path === "/api/v1/children") {
      return route.fulfill({
        json: {
          status: "success",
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
          ],
        },
      });
    }
    if (path === `/api/v1/consents/${LAYLA}`) {
      return route.fulfill({
        json: {
          status: "success",
          consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }],
        },
      });
    }
    if (path === "/api/v1/families/me") {
      if (request.method() === "DELETE") {
        const body = request.postDataJSON() as { password: string };
        calls.deletes.push(body);
        if (body.password === "Limited#1")
          return route.fulfill({ status: 429, json: { message: "Too many failed logins" } });
        if (body.password !== "Current#Pass1")
          return route.fulfill({ status: 403, json: { message: "The password is incorrect" } });
        return route.fulfill({ json: { status: "success", message: "Account deleted" } });
      }
      if (request.method() === "PATCH") Object.assign(account, request.postDataJSON());
      return answer();
    }
    if (path === "/api/v1/families/me/notifications") {
      const body = request.postDataJSON() as Record<string, boolean>;
      if (failWeeklyReport && "weeklyReport" in body)
        return route.fulfill({ status: 500, json: { message: "Server error" } });
      Object.assign(account.notifications, body);
      return answer();
    }
    if (path.startsWith("/api/v1/families/me/email")) {
      const body = (request.postDataJSON() ?? {}) as Record<string, string>;
      calls.emails.push({ path, body });
      const refuse = (status: number, error: string) =>
        route.fulfill({ status, json: { status: "fail", error, message: error } });
      if (path.endsWith("/confirm")) {
        if (body.code !== "123456") return refuse(400, "wrong_code");
        account.email = newEmail;
        return route.fulfill({ json: { status: "success", email: newEmail } });
      }
      if (body.password !== "Current#Pass1") return refuse(403, "wrong_password");
      if (body.email === "taken@example.com") return refuse(409, "email_taken");
      newEmail = body.email ?? "";
      return route.fulfill({ json: { status: "success" } });
    }
    if (path === "/api/v1/auth/password") {
      const body = request.postDataJSON() as { currentPassword: string };
      if (body.currentPassword !== "Current#Pass1")
        return route.fulfill({ status: 403, json: { message: "Current password is wrong" } });
      account.passwordChangedAt = NOW.toISOString();
      return route.fulfill({
        json: {
          status: "success",
          message: "Password changed",
          token: "e2e-new-token",
          passwordChangedAt: account.passwordChangedAt,
        },
      });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return calls;
}

/** Signs the synthetic parent in, then opens Parent profile from the sidebar. */
async function openProfile(page: Page) {
  await page.clock.setFixedTime(NOW);
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(new RegExp(`/en/dashboard\\?child=${LAYLA}$`), { timeout: 20000 });
  await page.getByRole("link", { name: "Parent profile" }).first().click();
  await expect(page).toHaveURL(new RegExp(`/en/dashboard/parent-profile\\?child=${LAYLA}$`), {
    timeout: 20000,
  });
}

test.describe("on a device in New York", () => {
  test.use({ timezoneId: "America/New_York" });

  test("saves the device's time zone on the family, once", async ({ page }) => {
    const calls = await mockParent(page);
    await openProfile(page);
    await expect(page.getByRole("region", { name: "Personal information" })).toBeVisible();
    expect(calls.patches).toEqual([
      { path: "/api/v1/families/me", body: { timeZone: "America/New_York" } },
    ]);
  });
});

test("edits the details, changes the password and saves each notification", async ({ page }) => {
  const calls = await mockParent(page);
  await openProfile(page);

  const main = page.getByRole("main");
  await expect(main.getByText("Parent account · 1 child · member since Sep 2026")).toBeVisible();
  const info = main.getByRole("region", { name: "Personal information" });
  await expect(info.getByRole("definition")).toHaveText([
    "Amina Al-Hassan",
    "amina@example.com",
    "English",
    "System",
  ]);

  // Edit: the name field takes the focus; the email has its own pop-up.
  await info.getByRole("button", { name: "Edit profile information" }).click();
  const name = info.getByRole("textbox", { name: "Full name" });
  await expect(name).toBeFocused();
  await expect(info.getByRole("textbox", { name: "Email" })).toBeDisabled();
  await name.fill(" ");
  await info.getByRole("button", { name: "Save changes" }).click();
  await expect(info.getByText("Enter your name.")).toBeVisible();
  await expect(name).toBeFocused();

  await name.fill("Amina H");
  await info.getByRole("combobox", { name: "Country" }).selectOption("AE");
  await info.locator("label", { hasText: "Dark" }).click();
  await expect(info.getByRole("radio", { name: "Dark" })).toBeChecked();
  // At once, before Save: the dashboard's frame carries the mode.
  await expect(page.locator('[data-theme="dark"]').first()).toBeAttached();
  await info.getByRole("button", { name: "Save changes" }).click();
  await expect(info.getByRole("definition")).toHaveText([
    "Amina H",
    "amina@example.com",
    "United Arab Emirates",
    "English",
    "Dark",
  ]);
  expect(calls.patches).toEqual([
    { path: "/api/v1/families/me", body: { name: "Amina H", country: "AE" } },
  ]);
  await expect(info.getByRole("status")).toHaveText("Changes saved");
  await expect(info.getByRole("button", { name: "Edit profile information" })).toBeFocused();

  // Password: a wrong current one, then the right one; the new token is used from then on.
  const security = main.getByRole("region", { name: "Safety and security" });
  await expect(security.getByText("Last changed 3 months ago")).toBeVisible();
  await security.getByRole("button", { name: "Change password" }).click();
  const dialog = page.getByRole("dialog", { name: "Change password" });
  await expect(dialog.getByLabel("Current password")).toBeFocused();
  await dialog.getByRole("button", { name: "Change password" }).click();
  // Current and new are both empty.
  await expect(dialog.getByText("Enter your password.")).toHaveCount(2);

  await dialog.getByLabel("Current password").fill("Not#Mine1");
  await dialog.getByLabel("New password", { exact: true }).fill("Brand#New2");
  await dialog.getByLabel("Confirm new password").fill("Brand#New2");
  await dialog.getByRole("button", { name: "Change password" }).click();
  await expect(dialog.getByText("That is not your current password.")).toBeVisible();

  await dialog.getByLabel("Current password").fill("Current#Pass1");
  await dialog.getByRole("button", { name: "Change password" }).click();
  await expect(dialog).toBeHidden();
  await expect(security.getByText("Your password was changed.")).toBeVisible();
  await expect(security.getByText("Last changed today")).toBeVisible();

  // Notifications save as they change, with the new token.
  const notifications = main.getByRole("region", { name: "Notifications" });
  const news = notifications.getByRole("checkbox", { name: "Product news by email" });
  await expect(news).not.toBeChecked();
  await news.check();
  await expect(news).toBeChecked();
  await expect(notifications.getByRole("status")).toHaveText("Notification settings saved.");
  expect(calls.patches.at(-1)).toEqual({
    path: "/api/v1/families/me/notifications",
    body: { productNews: true },
  });
  expect(calls.tokens.at(-1)).toBe("Bearer e2e-new-token");
});

test("puts a notification back when it cannot be saved", async ({ page }) => {
  await mockParent(page, true);
  await openProfile(page);

  const notifications = page.getByRole("region", { name: "Notifications" });
  const weekly = notifications.getByRole("checkbox", { name: "Weekly report is ready" });
  await weekly.click();
  await expect(notifications.getByText("We could not save this setting.")).toBeVisible();
  await expect(weekly).toBeChecked();
});

test("changes the site language at once, and keeps what was typed", async ({ page }) => {
  const calls = await mockParent(page);
  await openProfile(page);

  const info = page.getByRole("region", { name: "Personal information" });
  await info.getByRole("button", { name: "Edit profile information" }).click();
  await info.getByRole("textbox", { name: "Full name" }).fill("Amina H");
  await info.getByRole("radio", { name: "العربية" }).click();

  await expect(page).toHaveURL(new RegExp(`/ar/dashboard/parent-profile\\?child=${LAYLA}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ملف الوالدين");
  expect(calls.patches).toEqual([{ path: "/api/v1/families/me", body: { locale: "ar" } }]);
  const arabicInfo = page.getByRole("region", { name: "المعلومات الشخصية" });
  await expect(arabicInfo.getByRole("textbox", { name: "الاسم الكامل" })).toHaveValue("Amina H");
  await expect(arabicInfo.getByRole("radio", { name: "العربية" })).toBeChecked();
  const security = page.getByRole("region", { name: "الأمان والحماية" });
  await expect(security.getByText("آخر تغيير قبل 3 أشهر")).toBeVisible();
});

test("changes the email with the code sent to the new address", async ({ page }) => {
  const calls = await mockParent(page);
  await openProfile(page);

  const info = page.getByRole("region", { name: "Personal information" });
  await info.getByRole("button", { name: "Edit profile information" }).click();
  await info.getByRole("textbox", { name: "Full name" }).fill("Amina H");
  await info.getByRole("button", { name: "Change email" }).click();
  const dialog = page.getByRole("dialog");
  const email = dialog.getByRole("textbox", { name: "New email" });
  const password = dialog.getByLabel("Your password");
  const send = dialog.getByRole("button", { name: "Send code" });
  await expect(email).toBeFocused();
  await send.click();
  await expect(dialog.getByText("Enter your email.")).toBeVisible();
  await expect(dialog.getByText("Enter your password.")).toBeVisible();
  await email.fill("AMINA@example.com");
  await password.fill("Not#Mine1");
  await send.click();
  await expect(dialog.getByText("This is already your email.")).toBeVisible();
  expect(calls.emails).toEqual([]);

  await email.fill("taken@example.com");
  await send.click();
  await expect(dialog.getByText("That is not your password.")).toBeVisible();
  await expect(password).toBeFocused();
  await password.fill("Current#Pass1");
  await send.click();
  await expect(dialog.getByText("Another account already uses this email.")).toBeVisible();
  await email.fill("new@example.com");
  await send.click();

  await expect(dialog.getByRole("heading", { name: "Enter the code" })).toBeVisible();
  await expect(dialog.getByText("new@example.com")).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Resend code in/ })).toBeDisabled();
  const first = dialog.getByRole("textbox", { name: "Code, digit 1 of 6" });
  await expect(first).toBeFocused();
  const confirm = dialog.getByRole("button", { name: "Confirm email" });
  await expect(confirm).toBeDisabled();
  await page.keyboard.type("654321");
  await confirm.click();
  await expect(dialog.getByText("This code is not right.")).toBeVisible();
  await expect(first).toBeFocused();
  await page.keyboard.type("123456");
  await confirm.click();

  await expect(dialog).toBeHidden();
  await expect(info.getByRole("status")).toHaveText("Your email was changed.");
  await expect(info.getByRole("textbox", { name: "Email" })).toHaveValue("new@example.com");
  // The form behind the pop-up kept what was typed.
  await expect(info.getByRole("textbox", { name: "Full name" })).toHaveValue("Amina H");
  expect(calls.emails.at(-1)).toEqual({
    path: "/api/v1/families/me/email/confirm",
    body: { code: "123456" },
  });
  expect(calls.patches).toEqual([]);
});

test("a parent with Google only sets a password with the emailed code", async ({ page }) => {
  await mockParent(page, false, true);
  await openProfile(page);

  const security = page.getByRole("region", { name: "Safety and security" });
  await expect(security.getByText("You log in with Google")).toBeVisible();
  await expect(security.getByRole("button", { name: "Change password" })).toHaveCount(0);
  await security.getByRole("link", { name: "Set a password" }).click();
  await expect(page).toHaveURL(/\/en\/forgot-password$/);
  await expect(page.getByRole("textbox", { name: "Email" })).toHaveValue("amina@example.com");
});

test("says nothing was saved when nothing changed, and clears the message on the next edit", async ({
  page,
}) => {
  const calls = await mockParent(page);
  await openProfile(page);

  const info = page.getByRole("region", { name: "Personal information" });
  const edit = info.getByRole("button", { name: "Edit profile information" });
  await edit.click();
  await info.getByRole("button", { name: "Save changes" }).click();
  await expect(edit).toBeVisible();
  await expect(info.getByRole("status")).toHaveCount(0);
  expect(calls.patches).toEqual([]);

  await edit.click();
  await info.getByRole("textbox", { name: "Full name" }).fill("Amina H");
  await info.getByRole("button", { name: "Save changes" }).click();
  await expect(info.getByRole("status")).toHaveText("Changes saved");
  await edit.click();
  await expect(info.getByRole("status")).toHaveCount(0);
});

test("has no consent card, and the terms page cannot withdraw consent", async ({ page }) => {
  await mockParent(page);
  await openProfile(page);
  await expect(page.getByRole("region", { name: "Personal information" })).toBeVisible();
  await expect(page.getByText("Privacy and consent")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Review and accept" })).toHaveCount(0);

  await page.goto("/en/dashboard/privacy");
  await expect(page.getByText("Picture and voice features are on.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Withdraw|Accept/ })).toHaveCount(0);
});

test("deletes the account after the password and the tick", async ({ page }) => {
  const calls = await mockParent(page);
  await openProfile(page);
  // This device remembers the account for the sign-in page.
  await page.evaluate(() =>
    localStorage.setItem(
      "tibyan.accounts.v1",
      JSON.stringify([
        { email: "amina@example.com", name: "Amina" },
        { email: "other@example.com", name: "Other" },
      ]),
    ),
  );

  const zone = page.getByRole("region", { name: "Delete account" });
  await zone.getByRole("button", { name: "Delete account" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete your account?" });
  const confirm = dialog.getByRole("button", { name: "Delete account" });
  const password = dialog.getByLabel("Enter your password to confirm");
  await expect(confirm).toBeDisabled();
  await password.fill("Not#Mine1");
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("checkbox").check();
  await confirm.click();
  await expect(dialog.getByText("That is not your password.")).toBeVisible();
  await expect(password).toBeFocused();

  await password.fill("Limited#1");
  await confirm.click();
  await expect(dialog.getByText("Too many tries.")).toBeVisible();

  // Closed and opened again, it starts empty.
  await dialog.getByRole("button", { name: "Keep account" }).click();
  await expect(dialog).toBeHidden();
  await zone.getByRole("button", { name: "Delete account" }).click();
  await expect(password).toHaveValue("");
  await password.fill("Current#Pass1");
  await dialog.getByRole("checkbox").check();
  await confirm.click();

  await expect(page).toHaveURL(/\/en\/sign-in$/);
  expect(calls.deletes).toEqual([
    { password: "Not#Mine1" },
    { password: "Limited#1" },
    { password: "Current#Pass1" },
  ]);
  const kept = await page.evaluate(() => [
    localStorage.getItem("tibyan.session.v1"),
    localStorage.getItem("tibyan.accounts.v1"),
  ]);
  expect(kept).toEqual([null, JSON.stringify([{ email: "other@example.com", name: "Other" }])]);
});
