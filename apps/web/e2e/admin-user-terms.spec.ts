import { expect, test, type Page } from "@playwright/test";
import { openSignedIn } from "./admin-session";

// What a parent agreed to at sign-up, on their page in Users
const id = "a".repeat(24);
const row = {
  id,
  name: "Amina",
  email: "amina@family.io",
  role: "parent",
  status: "active",
  flags: [],
};

async function open(page: Page, more: object, locale = "en") {
  await page.route("**/api/v1/**", (r) => r.fulfill({ status: 503, json: {} }));
  await page.route("**/api/v1/admin/shell", (r) =>
    r.fulfill({ json: { openReports: 0, newReports: 0, unread: 0, openFlags: 0 } }),
  );
  await page.route("**/api/v1/admin/users?**", (r) =>
    r.fulfill({
      json: { users: [row], total: 1, page: 1, pages: 1, accounts: 1, needAttention: 0 },
    }),
  );
  await page.route(`**/api/v1/admin/users/${id}?**`, (r) =>
    r.fulfill({ json: { user: { ...row, children: 1, joinedAt: "2026-01-01", ...more } } }),
  );
  await openSignedIn(page, `/${locale}/admin/users/customers`, "admin", "platform_admin");
  await page.getByRole("button", { name: /View details/ }).click();
}

test("shows the agreement to the terms with its day and version", async ({ page }) => {
  await open(page, {
    terms: { version: "v1", at: "2026-01-01T09:30:00.000Z" },
    childConsentAt: "2026-01-01T09:30:00.000Z",
  });
  const terms = page.locator("dt", { hasText: "Terms and Conditions" }).locator("..");
  await expect(terms).toContainText("Agreed");
  await expect(terms).toContainText("2026");
  await expect(terms).toContainText("Version v1");
  await expect(page.locator("dt", { hasText: "Consent to children" }).locator("..")).toContainText(
    "Agreed",
  );
});

test("says so when there is no record of it", async ({ page }) => {
  await open(page, { terms: null, childConsentAt: null });
  await expect(page.getByText("No record of it")).toHaveCount(2);
});
