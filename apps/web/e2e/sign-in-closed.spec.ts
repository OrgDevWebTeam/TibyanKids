import { test, expect } from "@playwright/test";

// An admin suspended or deactivated the account (docs/contracts/login.md): the right password is
// answered with what happened, in both languages. The API answers are mocked.

for (const [status, en, ar] of [
  ["suspended", "Your account has been suspended.", "تم إيقاف حسابك."],
  ["deactivated", "Your account has been deactivated.", "تم تعطيل حسابك."],
] as const) {
  test(`a ${status} account is told so when signing in`, async ({ page }) => {
    await page.route("**/api/v1/auth/login", (route) =>
      route.fulfill({ status: 403, json: { status: "fail", error: `account_${status}` } }),
    );
    for (const [locale, text] of [
      ["en", en],
      ["ar", ar],
    ]) {
      await page.goto(`/${locale}/sign-in`);
      await page.locator("#login-email").fill("amina@example.test");
      await page.locator("#login-password").fill("Password123!");
      await page.locator(".auth-submit").click();
      await expect(page.locator(".auth-form-problem")).toContainText(text!);
      await expect(page).toHaveURL(new RegExp(`/${locale}/sign-in`));
    }
  });
}
