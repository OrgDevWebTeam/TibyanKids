import { test, expect, type Page } from "@playwright/test";

// A new staff member's first password, from the link in the invitation email, with a mocked API.

const EMAIL = "new+teacher@example.org";
const LINK = "/en/set-password#email=" + encodeURIComponent(EMAIL);

async function typeCode(page: Page, code: string) {
  for (const [i, digit] of [...code].entries())
    await page.getByRole("textbox", { name: `Setup code, digit ${i + 1} of 6` }).fill(digit);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
}

test("the link opens on the code; a refused code keeps the password, then the account is ready", async ({
  page,
}) => {
  const sent: unknown[] = [];
  await page.route("**/api/v1/auth/reset-password", (route) => {
    const body = route.request().postDataJSON() as { code: string };
    sent.push(body);
    return body.code === "123456"
      ? route.fulfill({ json: { status: "success" } })
      : route.fulfill({ status: 400, json: { status: "fail", message: "wrong" } });
  });
  await page.goto(LINK);
  await expect(page.getByRole("heading", { name: "Set up your account" })).toBeVisible();
  await expect(page.getByText(EMAIL)).toBeVisible();
  await typeCode(page, "999999");
  await page.getByLabel("Password", { exact: true }).fill("MyFirst456?");
  await page.getByLabel("Confirm password", { exact: true }).fill("MyFirst456?");
  await page.getByRole("button", { name: "Save and finish" }).click();
  await expect(page.getByText(/wrong or has expired/)).toBeVisible();
  await typeCode(page, "123456");
  await page.getByRole("button", { name: "Save and finish" }).click();
  await expect(page.getByRole("heading", { name: "Your account is ready!" })).toBeVisible();
  expect(sent.at(-1)).toEqual({ email: EMAIL, code: "123456", newPassword: "MyFirst456?" });
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/en\/sign-in$/);
});

test("a new code can be asked for at once, and the language switch keeps the email", async ({
  page,
}) => {
  const asked: unknown[] = [];
  await page.route("**/api/v1/auth/forgot-password", (route) => {
    asked.push(route.request().postDataJSON());
    return route.fulfill({ json: { status: "success" } });
  });
  await page.goto(LINK);
  await page.getByRole("button", { name: /resend/i }).click();
  await expect(page.locator(".auth-resend-button")).toBeDisabled();
  expect(asked).toEqual([{ email: EMAIL }]);
  await page.locator('header a[hreflang="ar"]').click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.reload();
  await expect(page.getByRole("heading", { name: "إعداد حسابك" })).toBeVisible();
  await expect(page.getByText(EMAIL)).toBeVisible();
});

test("without an email in the address, it asks for it first", async ({ page }) => {
  await page.goto("/en/set-password");
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send setup code" })).toBeVisible();
});

test("the link after a recovery opens on the code, with words for a parent", async ({ page }) => {
  await page.route("**/api/v1/auth/reset-password", (route) =>
    route.fulfill({ json: { status: "success" } }),
  );
  await page.goto("/en/recover-account#email=" + encodeURIComponent("parent@example.org"));
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByText("parent@example.org")).toBeVisible();
  for (const [i, digit] of [..."123456"].entries())
    await page.getByRole("textbox", { name: `Reset code, digit ${i + 1} of 6` }).fill(digit);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("New password", { exact: true }).fill("Another456?");
  await page.getByLabel("Confirm new password", { exact: true }).fill("Another456?");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("heading", { name: "Password changed!" })).toBeVisible();
});
