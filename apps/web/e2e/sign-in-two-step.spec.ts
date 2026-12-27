import { expect, test, type Page } from "./test";

// An admin's sign-in in two steps, with a mocked API (apps/api/tests/features/admin/admin-two-step.test.js)
const challenge = "a".repeat(64);
const user = { id: "admin", name: "Mona", email: "mona@tibyan.io", role: "platform_admin" };

async function open(page: Page, locale = "en") {
  const asked: object[] = [];
  await page.route("**/api/v1/**", (r) => r.fulfill({ status: 503, json: {} }));
  await page.route("**/api/v1/auth/login", (r) =>
    r.fulfill({
      json: { twoStep: { challenge, email: "mo•••@tibyan.io", minutes: 10, sent: true } },
    }),
  );
  await page.route("**/api/v1/auth/login/verify", (r) => {
    const body = r.request().postDataJSON() as { code: string };
    asked.push(body);
    return body.code === "123456"
      ? r.fulfill({ json: { token: "e2e-token", user } })
      : r.fulfill({ status: 400, json: { error: "wrong_code", attemptsLeft: 4 } });
  });
  await page.goto(`/${locale}/sign-in`);
  await page.locator("#login-email").fill(user.email);
  await page.locator("#login-password").fill("Password123!");
  await page.locator("form .auth-submit").click();
  return asked;
}
const boxes = (page: Page) => page.locator(".auth-code-digit");
const signedIn = (page: Page) =>
  page.evaluate(() => localStorage.getItem("tibyan.session.v1") !== null);

test("asks an admin for the emailed code before signing in", async ({ page }) => {
  const asked = await open(page);
  await expect(page.getByText("Enter your sign-in code")).toBeVisible();
  await expect(page.getByText("mo•••@tibyan.io")).toBeVisible();
  await expect(boxes(page)).toHaveCount(6);
  expect(await signedIn(page)).toBe(false);
  await boxes(page).first().focus();
  await page.keyboard.type("000000");
  await page.keyboard.press("Enter");
  await expect(page.getByText("That code is incorrect. Please try again.")).toBeVisible();
  await expect(boxes(page).first()).toBeFocused();
  await page.keyboard.type("123456");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/en\/admin/, { timeout: 15000 });
  expect(await signedIn(page)).toBe(true);
  expect(asked.at(-1)).toEqual({ challenge, code: "123456" });
});

test("goes back to the password, in Arabic too", async ({ page }) => {
  await open(page, "ar");
  await expect(page.getByText("أدخل رمز تسجيل الدخول")).toBeVisible();
  await page.getByRole("button", { name: "العودة إلى تسجيل الدخول" }).click();
  await expect(page.locator("#login-password")).toBeVisible();
  expect(await signedIn(page)).toBe(false);
});
