import { test, expect, type Page } from "@playwright/test";

// The parent's consent for their children on the sign-up form, and the public terms page it links to,
// with synthetic data: the API answers are mocked.

async function openAccountStep(page: Page) {
  const bodies: Record<string, unknown>[] = [];
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path !== "/api/v1/auth/register")
      return route.fulfill({ status: 404, json: { message: "Not found" } });
    bodies.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({
      status: 201,
      json: {
        status: "success",
        token: "waiting",
        user: { id: "e2e-parent-0002", role: "parent", name: "Amina", email: "amina@example.test" },
      },
    });
  });
  await page.goto("/en/sign-up");
  await page.locator("#signup-name").fill("Amina");
  await page.locator(".auth-submit").click();
  await page.locator("#signup-email").fill("amina@example.test");
  await page.locator("#signup-password").fill("Password123!");
  await page.locator("#signup-confirm").fill("Password123!");
  return bodies;
}

test("an account needs both ticks, and the consent is sent", async ({ page }) => {
  const bodies = await openAccountStep(page);
  const policy = page.getByRole("checkbox", { name: /I'm a parent or guardian/ });
  const consent = page.getByRole("checkbox", { name: /recording my child's voice/ });

  await policy.check({ force: true });
  await page.locator(".auth-submit").click();
  await expect(consent).toHaveAttribute("aria-invalid", "true");
  expect(bodies).toHaveLength(0);

  await consent.check({ force: true });
  await page.locator(".auth-submit").click();
  await expect(page.getByRole("heading", { name: "Verify your email" })).toBeVisible();
  expect(bodies).toEqual([expect.objectContaining({ policyVersion: "v1", childConsent: true })]);
});

test("the consent's link opens the terms without logging in and keeps the form", async ({
  page,
}) => {
  await openAccountStep(page);
  const opened = page.waitForEvent("popup");
  await page.getByRole("link", { name: /Terms and Conditions/ }).click();
  const terms = await opened;
  await expect(terms).toHaveURL(/\/en\/terms$/);
  await expect(
    terms.getByRole("heading", { name: "Terms and Conditions", level: 1 }),
  ).toBeVisible();
  await expect(terms.getByText(/we store recordings for 14 days/)).toBeVisible();

  await expect(page.locator("#signup-email")).toHaveValue("amina@example.test");
  await expect(
    page.getByRole("checkbox", { name: /recording my child's voice/ }),
  ).not.toBeChecked();
});
