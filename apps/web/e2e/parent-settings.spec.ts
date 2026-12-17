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
  joinedAt: string;
  passwordChangedAt: string | null;
  passwordUnset?: true;
  notifications: Record<string, boolean>;
  timeZone: string | null;
};

/** What the parent's API was sent: each PATCH body, each account DELETE body, and the token of every call after login. */
type Calls = { patches: { path: string; body: unknown }[]; deletes: unknown[]; tokens: string[] };

/** The parent's API: one child with consent, the account and its three changes. */
async function mockParent(
  page: Page,
  failWeeklyReport = false,
  passwordUnset = false,
  timeZone: string | null = "Asia/Amman",
) {
  const calls: Calls = { patches: [], deletes: [], tokens: [] };
  const account: Account = {
    name: "Amina Al-Hassan",
    email: "amina@example.com",
    country: null,
    locale: "en",
    joinedAt: "2026-09-01T09:00:00.000Z",
    passwordChangedAt: null,
    ...(passwordUnset ? { passwordUnset } : {}),
    timeZone,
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

  // Edit: the name field takes the focus; the email cannot change.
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
  // The dashboard's frame carries the mode.
  await expect(page.locator('[data-theme="dark"]').first()).toBeAttached();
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
  const news = notifications.getByRole("checkbox", { name: "Product news" });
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

test.describe("a family that never sent its time zone", () => {
  test.use({ timezoneId: "Asia/Amman" });

  test("saves the browser's zone once, and never changes one already there", async ({ page }) => {
    const calls = await mockParent(page, false, false, null);
    await openProfile(page);
    await expect
      .poll(() => calls.patches)
      .toEqual([{ path: "/api/v1/families/me", body: { timeZone: "Asia/Amman" } }]);
    await page.reload();
    await expect(page.getByRole("region", { name: "Notifications" })).toBeVisible();
    expect(calls.patches).toHaveLength(1);
  });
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

test("switches the site language and opens the profile in Arabic", async ({ page }) => {
  const calls = await mockParent(page);
  await openProfile(page);

  const info = page.getByRole("region", { name: "Personal information" });
  await info.getByRole("button", { name: "Edit profile information" }).click();
  await info.getByRole("radio", { name: "العربية" }).check();
  await info.getByRole("button", { name: "Save changes" }).click();

  await expect(page).toHaveURL(new RegExp(`/ar/dashboard/parent-profile\\?child=${LAYLA}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ملف الوالدين");
  expect(calls.patches).toEqual([{ path: "/api/v1/families/me", body: { locale: "ar" } }]);
  await expect(page.getByRole("status").filter({ hasText: "تم حفظ التغييرات" })).toBeVisible();
  const security = page.getByRole("region", { name: "الأمان والحماية" });
  await expect(security.getByText("آخر تغيير قبل 3 أشهر")).toBeVisible();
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

  // The theme is this device's only, and still counts as a change.
  await edit.click();
  await info.locator("label", { hasText: "Dark" }).click();
  await info.getByRole("button", { name: "Save changes" }).click();
  await expect(info.getByRole("status")).toHaveText("Changes saved");
  await edit.click();
  await expect(info.getByRole("status")).toHaveCount(0);
});

test("has no consent card, and the policy page cannot withdraw consent", async ({ page }) => {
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
