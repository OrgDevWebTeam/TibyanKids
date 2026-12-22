import { test, expect, type Page } from "@playwright/test";

// The content admin's workspace frame (tibyan v2, "content admin": the sidebar and top bar of every
// frame, "Notifications dropdown" and "Navigation drawer open"), with synthetic data: the API
// answers are mocked. Calls the test does not answer get a 404.

const CONTENT_ADMIN = {
  token: "e2e-content-admin-token",
  user: { id: "e2e-content-0001", role: "content_admin", name: "Huda" },
};

const INBOX = {
  status: "success",
  unread: 1,
  next: null,
  notifications: [
    {
      id: "n1",
      type: "content_approved",
      title: { en: '"Wudu step by step" was approved', ar: 'تمت الموافقة على "Wudu step by step"' },
      read: false,
      createdAt: "2026-12-13T06:20:00.000Z",
    },
  ],
};

/** Signs the synthetic content admin in through the dev session page. */
async function signIn(page: Page) {
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/v1/auth/login") {
      return route.fulfill({ json: { status: "success", ...CONTENT_ADMIN } });
    }
    if (path === "/api/v1/notifications") return route.fulfill({ json: INBOX });
    if (path.endsWith("/read")) return route.fulfill({ json: { status: "success", unread: 0 } });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-content");
  await page.getByRole("button", { name: "Start session" }).click();
}

test("opens the content workspace with its 8 pages after sign-in", async ({ page }) => {
  await signIn(page);

  await expect(page).toHaveURL(/\/en\/admin\/content$/);
  await expect(page.getByRole("heading", { name: "Content", exact: true })).toBeVisible();
  await expect(page.getByText("Role: Content Admin")).toBeVisible();
  await expect(page.getByText("Child World · Admin", { exact: true })).toBeVisible();

  const nav = page.getByRole("navigation", { name: "Content pages" }).first();
  await expect(nav.getByRole("listitem")).toHaveCount(8);
  await expect(nav.getByRole("link", { name: "Content", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  for (const name of [
    "Planets Content",
    "Placement test",
    "Building a Story",
    "Drafts",
    "Approvals",
    "Notifications",
    "Admin profile",
  ]) {
    await expect(nav.getByText(name, { exact: true })).toBeVisible();
  }
});

test("keeps a content admin out of the platform admin's pages", async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveURL(/\/en\/admin\/content$/);

  await page.goto("/en/admin/audit");
  await expect(page).toHaveURL(/\/en\/admin\/content$/);
  await expect(page.getByRole("heading", { name: "Content", exact: true })).toBeVisible();
});

test("the bell shows the unread notice and opens it in the dropdown", async ({ page }) => {
  await signIn(page);

  await page.getByRole("button", { name: "Notifications, 1 unread" }).click();
  await expect(page.getByText('"Wudu step by step" was approved')).toBeVisible();
});

test("draws the workspace in Arabic", async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveURL(/\/en\/admin\/content$/);

  await page.goto("/ar/admin/content");
  await expect(page.getByRole("heading", { name: "المحتوى", exact: true })).toBeVisible();
  await expect(page.locator("aside").getByText("مساحة المحتوى")).toBeVisible();
  await expect(page.getByText("الدور: مسؤول المحتوى")).toBeVisible();
});

test("opens the pages in a drawer on phones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await expect(page).toHaveURL(/\/en\/admin\/content$/);

  await page.getByRole("button", { name: "Open menu" }).click();
  const drawer = page.getByRole("dialog", { name: "Content menu" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText("Content workspace")).toBeVisible();
  await expect(drawer.getByText("Admin profile")).toBeVisible();
});
