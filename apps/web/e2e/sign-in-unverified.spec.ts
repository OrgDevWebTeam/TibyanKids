import { test, expect, type Page } from "@playwright/test";

// Logging in before the email is verified (docs/contracts/login.md), with synthetic data: the API
// answers are mocked. The right password leads to the code screen, not into the account.

const EMAIL = "amina@example.test";
const NEW_EMAIL = "amina.new@example.test";
const USER = { id: "e2e-parent-0001", role: "parent", name: "Amina", email: EMAIL };

async function mockApi(page: Page) {
  const calls: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    // Whether Google sign-in is on: every sign-in page asks
    if (path !== "/platform") calls.push(path);
    if (path === "/auth/login") {
      return route.fulfill({
        status: 403,
        json: { status: "fail", error: "email_not_verified", token: "waiting", user: USER },
      });
    }
    if (path.startsWith("/auth/")) {
      expect(request.headers().authorization).toBe("Bearer waiting");
      if (path === "/auth/verify-email-code") {
        const right = (request.postDataJSON() as { code: string }).code === "1234";
        return right
          ? route.fulfill({ json: { status: "success" } })
          : route.fulfill({ status: 400, json: { message: "Wrong code", attemptsLeft: 4 } });
      }
      return route.fulfill({ json: { status: "success" } });
    }
    // The new family has no children yet.
    if (path === "/children") return route.fulfill({ json: { status: "success", children: [] } });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return calls;
}

async function logIn(page: Page) {
  await page.goto("/en/sign-in");
  await page.locator("#login-email").fill(EMAIL);
  await page.locator("#login-password").fill("Password123!");
  await page.locator(".auth-submit").click();
  await expect(page.getByRole("heading", { name: "Verify your email" })).toBeVisible();
}

async function typeCode(page: Page, code: string) {
  const boxes = page.locator(".auth-code-digit");
  for (const [index, digit] of [...code].entries()) await boxes.nth(index).fill(digit);
  await page.getByRole("button", { name: "Verify email" }).click();
}

test("asks for a new code, and opens the account only once it is right", async ({ page }) => {
  const calls = await mockApi(page);
  await logIn(page);
  await expect(page.getByText(EMAIL)).toBeVisible();
  expect(calls).toEqual(["/auth/login", "/auth/resend-verification"]);

  await typeCode(page, "9999");
  await expect(page.getByText("That code is incorrect. Please try again.")).toBeVisible();
  await typeCode(page, "1234");
  await expect(page.getByRole("heading", { name: /Amina/ })).toBeVisible({ timeout: 10000 });
});

test("lets the parent correct the email without the sign-up fields", async ({ page }) => {
  const calls = await mockApi(page);
  await logIn(page);
  await page.getByRole("button", { name: "Change email" }).click();
  await expect(page.locator("#signup-email")).toHaveValue(EMAIL);
  await expect(page.locator("#signup-password")).toHaveCount(0);

  await page.locator("#signup-email").fill(NEW_EMAIL);
  await page.locator(".auth-submit").click();
  await expect(page.getByRole("heading", { name: "Verify your email" })).toBeVisible();
  await expect(page.getByText(NEW_EMAIL)).toBeVisible();
  expect(calls).toContain("/auth/email");
});

test("opens the dashboard after the account is verified, with no consent pop-up", async ({
  page,
}) => {
  await mockApi(page);
  await logIn(page);
  await typeCode(page, "1234");
  // "Done!" is a state, not a button: the account opens by itself.
  await expect(page.getByText("Done!")).toBeVisible();
  await expect(page.getByRole("button", { name: /Done!|Continue/ })).toHaveCount(0);
  await expect(page.locator("#empty-dashboard-title")).toBeVisible({ timeout: 10000 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
