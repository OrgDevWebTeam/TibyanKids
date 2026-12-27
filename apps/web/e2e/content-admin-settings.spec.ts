import { test, expect, type Page } from "@playwright/test";

// The content admin's Settings, the same page as the reviewer's (Mousa, 2026-12-27): the details,
// the email, the password, the language and the theme, with no notification switches. Synthetic
// data: the API answers are mocked. Calls the test does not answer get a 404.

const CONTENT_ADMIN = {
  token: "e2e-content-admin-token",
  user: { id: "e2e-content-0001", role: "content_admin", name: "Huda K." },
};

type Account = {
  name: string;
  email: string;
  locale: "en" | "ar";
  joinedAt: string;
  passwordChangedAt: string | null;
};

/** Signs the synthetic content admin in, with an account the mocked API keeps. */
async function signIn(page: Page) {
  const account: Account = {
    name: "Huda K.",
    email: "huda@example.com",
    locale: "en",
    joinedAt: "2025-09-02T08:00:00.000Z",
    passwordChangedAt: null,
  };
  const calls: { path: string; body: unknown }[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const body = request.postData() ? JSON.parse(request.postData()!) : undefined;
    if (path === "/api/v1/auth/login") {
      return route.fulfill({ json: { status: "success", ...CONTENT_ADMIN } });
    }
    if (path === "/api/v1/notifications") {
      return route.fulfill({
        json: { status: "success", unread: 0, notifications: [], next: null },
      });
    }
    if (path.startsWith("/api/v1/content-admin/me")) {
      calls.push({ path, body });
      if (path.endsWith("/me") && request.method() === "PATCH") Object.assign(account, body);
      if (path.endsWith("/email")) return route.fulfill({ json: { status: "success" } });
      return route.fulfill({ json: { status: "success", account } });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-content");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/content$/);
  return calls;
}

async function openSettings(page: Page) {
  const nav = page.getByRole("navigation", { name: "Content pages" }).first();
  await expect(nav.getByRole("link", { name: "Admin profile" })).toHaveCount(0);
  await nav.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/profile$/);
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
}

test("shows the details, the password, the language, the theme and log out, with no switches", async ({
  page,
}) => {
  await signIn(page);
  await openSettings(page);

  await expect(page.getByText("Your details, password, language and theme.")).toBeVisible();
  await expect(page.getByText("huda@example.com")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Security" })).toBeVisible();
  await expect(page.getByText("Website language", { exact: true })).toBeVisible();
  await expect(page.getByText("Theme", { exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByText("Your drafts stay saved.")).toBeVisible();
});

test("opens Settings at its own address, apart from the platform admin's", async ({ page }) => {
  await signIn(page);
  await page.goto("/en/admin/profile");
  await expect(page).toHaveURL(/\/en\/admin\/profile$/);
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
});

test("saves a new name, and asks for the password before a new email", async ({ page }) => {
  const calls = await signIn(page);
  await openSettings(page);

  await page.getByRole("button", { name: "Edit profile information" }).click();
  await page.getByLabel("Full name").fill("Huda Kamal");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("definition").filter({ hasText: "Huda Kamal" })).toBeVisible();
  expect(calls).toContainEqual({ path: "/api/v1/content-admin/me", body: { name: "Huda Kamal" } });

  await page.getByRole("button", { name: "Edit profile information" }).click();
  await page.getByRole("textbox", { name: "Email" }).fill("huda.k@example.com");
  await page.getByRole("button", { name: "Save changes" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("textbox").first()).toHaveValue("huda.k@example.com");
});

test("shows the page in Arabic", async ({ page }) => {
  await signIn(page);
  await page.goto("/ar/admin/profile");
  await expect(page.getByRole("heading", { name: "الإعدادات", exact: true })).toBeVisible();
  await expect(page.getByText("بياناتك وكلمة المرور واللغة والمظهر.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "الأمان" })).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
});
