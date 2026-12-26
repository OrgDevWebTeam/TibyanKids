import { test, expect, type Page } from "@playwright/test";

// The content admin's Admin profile (tibyan v2, "content admin" · Admin profile, 434-168251), with
// synthetic data: the API answers are mocked. Calls the test does not answer get a 404.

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
  notifications: { reviewDecisions: boolean; contentReports: boolean; productNews: boolean };
};

/** Signs the synthetic content admin in, with an account the mocked API keeps. */
async function signIn(page: Page) {
  const account: Account = {
    name: "Huda K.",
    email: "huda@example.com",
    locale: "en",
    joinedAt: "2025-09-02T08:00:00.000Z",
    passwordChangedAt: null,
    notifications: { reviewDecisions: true, contentReports: true, productNews: false },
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
      if (path.endsWith("/notifications")) Object.assign(account.notifications, body);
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

async function openProfile(page: Page) {
  const nav = page.getByRole("navigation", { name: "Content pages" }).first();
  await nav.getByRole("link", { name: "Admin profile" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/profile$/);
  await expect(page.getByRole("heading", { name: "Admin profile", exact: true })).toBeVisible();
}

test("shows the details, security, the switches and log out", async ({ page }) => {
  await signIn(page);
  await openProfile(page);

  await expect(page.getByText("Your details, security and notifications.")).toBeVisible();
  await expect(page.getByText("Content Admin · member since Sep 2025")).toBeVisible();
  await expect(page.getByText("huda@example.com")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Security" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Review decisions" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Reports on my content" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Product news by email" })).not.toBeChecked();
  await expect(page.getByText("Your drafts stay saved.")).toBeVisible();
});

test("saves a switch as soon as it changes", async ({ page }) => {
  const calls = await signIn(page);
  await openProfile(page);

  await page.getByText("Reports on my content", { exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Reports on my content" })).not.toBeChecked();
  expect(calls).toContainEqual({
    path: "/api/v1/content-admin/me/notifications",
    body: { contentReports: false },
  });
});

test("saves a new name, and asks for the password before a new email", async ({ page }) => {
  const calls = await signIn(page);
  await openProfile(page);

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
  await expect(page.getByRole("heading", { name: "ملف المسؤول", exact: true })).toBeVisible();
  await expect(page.getByText("بياناتك والأمان والإشعارات.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "قرارات المراجعة" })).toBeChecked();
  await expect(page.getByRole("heading", { name: "الأمان" })).toBeVisible();
});
