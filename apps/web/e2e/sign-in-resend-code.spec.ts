import { test, expect, type Page } from "./test";

// "Resend code" and "Verify email" say what happened, in both languages. The API answers are mocked with synthetic data.

const EMAIL = "amina@example.test";
const USER = { id: "e2e-parent-0003", role: "parent", name: "Amina", email: EMAIL };
const WORDS = {
  en: {
    codeTitle: "Verify your email",
    hint: "Enter all four digits to continue.",
    resent: "We sent you a new code. The older code no longer works.",
    wait: "Too many tries. Please wait a few minutes and try again.",
    unsent: "We could not send the email now. Please try again in a few minutes.",
    unreachable: "We could not reach Tibyan Kids. Please try again.",
    resetResent: "If this email has an account, we sent it a new code. Only the newest code works.",
  },
  ar: {
    codeTitle: "تأكيد بريدك الإلكتروني",
    hint: "أدخل الأرقام الأربعة للمتابعة.",
    resent: "أرسلنا إليك رمزًا جديدًا. لم يعد الرمز السابق يعمل.",
    wait: "محاولات كثيرة. انتظر بضع دقائق ثم حاول مرة أخرى.",
    unsent: "تعذّر إرسال الرسالة الآن. حاول مرة أخرى بعد بضع دقائق.",
    unreachable: "تعذّر الاتصال بتبيان كيدز. حاول مرة أخرى.",
    resetResent:
      "إذا كان لهذا البريد حساب، فقد أرسلنا إليه رمزًا جديدًا. أحدث رمز فقط هو الذي يعمل.",
  },
};
type Locale = keyof typeof WORDS;
const LOCALES = Object.keys(WORDS) as Locale[];

/** Mocks the API; `resend` holds the status of each answer to "Resend code", the last one for the rest. */
async function mockApi(page: Page, resend: number[]) {
  let asked = 0;
  await page.clock.install();
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    if (path === "/auth/register")
      return route.fulfill({ status: 201, json: { token: "waiting", user: USER } });
    if (path === "/auth/login")
      return route.fulfill({
        status: 403,
        json: { error: "email_not_verified", token: "waiting", user: USER },
      });
    if (path === "/auth/resend-verification") {
      const status = resend[Math.min(asked, resend.length - 1)]!;
      asked += 1;
      return route.fulfill({ status, json: { status: status === 200 ? "success" : "fail" } });
    }
    if (path === "/auth/forgot-password") return route.fulfill({ json: { status: "success" } });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
}

async function signUp(page: Page, locale: Locale) {
  await page.goto(`/${locale}/sign-up`);
  await page.locator("#signup-name").fill("Amina");
  await page.locator(".auth-submit").click();
  await page.locator("#signup-email").fill(EMAIL);
  await page.locator("#signup-password").fill("Password123!");
  await page.locator("#signup-confirm").fill("Password123!");
  await page.locator("#signup-policy").check({ force: true });
  await page.locator("#signup-child-consent").check({ force: true });
  await page.locator(".auth-submit").click();
  await expect(page.getByRole("heading", { name: WORDS[locale].codeTitle })).toBeVisible();
}

async function logIn(page: Page, locale: Locale) {
  await page.goto(`/${locale}/sign-in`);
  await page.locator("#login-email").fill(EMAIL);
  await page.locator("#login-password").fill("Password123!");
  await page.locator(".auth-submit").click();
  await expect(page.getByRole("heading", { name: WORDS[locale].codeTitle })).toBeVisible();
}

const resendButton = (page: Page) => page.locator(".auth-resend-button");
const boxes = (page: Page) => page.locator(".auth-code-digit");

/** Asks for a new code, after the 30 seconds if they are still running. */
async function resend(page: Page) {
  if (await resendButton(page).isDisabled()) await page.clock.fastForward(31_000);
  await resendButton(page).click();
}

for (const locale of LOCALES) {
  const words = WORDS[locale];

  test(`${locale}: a new code is said on the screen until the person types`, async ({ page }) => {
    await mockApi(page, [200]);
    await signUp(page, locale);
    const line = page.locator("#code-msg");
    await expect(line).toHaveText(words.hint);

    await resend(page);
    await expect(line).toHaveText(words.resent);
    await expect(line).toBeVisible();
    await expect(line).toHaveAttribute("data-tone", "ok");
    await expect(resendButton(page)).toBeDisabled();
    await expect(boxes(page).first()).toBeFocused();

    await boxes(page).first().fill("1");
    await expect(line).toHaveText(words.hint);
  });

  test(`${locale}: too many requests and an unsent email have words of their own`, async ({
    page,
  }) => {
    await mockApi(page, [200, 429, 503, 500]);
    await signUp(page, locale);
    await resend(page);
    await expect(page.locator("#code-msg")).toHaveText(words.resent);

    for (const problem of [words.wait, words.unsent, words.unreachable]) {
      await resend(page);
      await expect(page.getByRole("alert").filter({ hasText: problem })).toBeVisible();
      // The news of the code before is gone, and another try needs no waiting
      await expect(page.locator("#code-msg")).toHaveText(words.hint);
      await expect(resendButton(page)).toBeEnabled();
    }
  });

  test(`${locale}: too many requests on "Verify email" says to wait and keeps the code`, async ({
    page,
  }) => {
    await mockApi(page, [200]);
    await page.route("**/api/v1/auth/verify-email-code", (route) =>
      route.fulfill({ status: 429, json: { status: "fail" } }),
    );
    await signUp(page, locale);
    await boxes(page).first().focus();
    await page.keyboard.type("1234");
    await page.locator(".auth-submit").click();
    await expect(page.getByRole("alert").filter({ hasText: words.wait })).toBeVisible();
    // The code was not tried, so it is not called wrong
    await expect(page.locator("#code-msg")).toHaveText(words.hint);
    await expect(boxes(page).last()).toHaveValue("4");
  });

  for (const [status, name] of [
    [429, "wait"],
    [503, "unsent"],
  ] as const) {
    test(`${locale}: logging in says why no code came (${status}), until one is sent`, async ({
      page,
    }) => {
      await mockApi(page, [status, 200]);
      await logIn(page, locale);
      const problem = page.locator(".auth-form-problem");
      await expect(problem).toHaveText(words[name]);

      await resend(page);
      await expect(page.locator("#code-msg")).toHaveText(words.resent);
      await expect(problem).toHaveCount(0);

      // "Change email" and back: the old problem does not return
      await page.locator(".auth-center").click();
      await page.locator(".auth-back").click();
      await expect(page.locator("#code-msg")).toHaveText(words.hint);
      await expect(problem).toHaveCount(0);
    });
  }

  test(`${locale}: a forgotten password does not say whether the email has an account`, async ({
    page,
  }) => {
    await mockApi(page, [200]);
    await page.goto(`/${locale}/forgot-password`);
    await page.locator("input[type='email']").fill(EMAIL);
    await page.locator(".auth-submit").click();
    await expect(boxes(page)).toHaveCount(6);

    await resend(page);
    const line = page.locator("#reset-code-msg");
    await expect(line).toHaveText(words.resetResent);
    await boxes(page).first().fill("1");
    await expect(line).not.toHaveText(words.resetResent);
  });

  test(`${locale}: an admin's sign-in says a new code was sent`, async ({ page }) => {
    await mockApi(page, [200]);
    await page.route("**/api/v1/auth/login", (route) =>
      route.fulfill({
        json: {
          twoStep: { challenge: "a".repeat(64), email: "mo•••@a.test", minutes: 10, sent: true },
        },
      }),
    );
    await page.route("**/api/v1/auth/login/resend", (route) =>
      route.fulfill({ json: { status: "success", sent: true } }),
    );
    await page.goto(`/${locale}/sign-in`);
    await page.locator("#login-email").fill("mona@a.test");
    await page.locator("#login-password").fill("Password123!");
    await page.locator(".auth-submit").click();
    await expect(boxes(page)).toHaveCount(6);

    await resend(page);
    const line = page.locator("#admin-code-msg");
    await expect(line).toHaveText(words.resent);
    await boxes(page).first().fill("1");
    await expect(line).not.toHaveText(words.resent);
  });
}
