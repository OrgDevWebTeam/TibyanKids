import { test, expect, type Page } from "@playwright/test";

// The teacher's settings (FE-08, Figma "tibyan v2", 10 · Settings: Default and Log out confirm),
// on Mousa's teacher-settings contract. Synthetic data: the API answers are mocked, and calls the
// test does not answer get a 404.

/** The teacher's API: the settings, and the language a change sends (or a failure). */
async function mockTeacher(page: Page, saveStatus = 200) {
  const saved: unknown[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const { pathname: path } = new URL(request.url());
    const ok = (body: object = {}) => route.fulfill({ json: { status: "success", ...body } });

    if (path === "/api/v1/auth/login") {
      return ok({
        token: "e2e-teacher-token",
        user: { id: "64b000000000000000000001", role: "teacher", name: "Mariam Saleh" },
      });
    }
    if (path === "/api/v1/teacher/settings" && request.method() === "GET") {
      return ok({ settings: { locale: "en", timeZone: "Asia/Amman" } });
    }
    if (path === "/api/v1/teacher/settings" && request.method() === "PATCH") {
      const body = request.postDataJSON() as { locale: string };
      saved.push(body);
      if (saveStatus !== 200) return route.fulfill({ status: saveStatus, json: { message: "No" } });
      return ok({ settings: { locale: body.locale, timeZone: "Asia/Amman" } });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return saved;
}

/** Signs the synthetic teacher in, then opens Settings from the sidebar. */
async function openSettings(page: Page) {
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-teacher");
  await page.getByRole("button", { name: "Start session" }).click();
  await page.waitForURL(/\/en\/teacher\//);
  await page
    .getByRole("navigation", { name: "Teacher pages" })
    .first()
    .getByRole("link", { name: "Settings" })
    .click();
  await page.waitForURL(/\/teacher\/settings$/);
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
}

test.describe("Teacher's settings", () => {
  test("changes the theme at once and the language on the account", async ({ page }) => {
    const saved = await mockTeacher(page);
    await openSettings(page);

    const language = page.getByRole("group", { name: "Language" });
    await expect(language.getByRole("radio", { name: "English" })).toBeChecked();
    const zone = page.getByRole("combobox", { name: "Time zone" });
    await expect(zone).toBeDisabled();
    await expect(zone).toContainText("Amman (GMT+3)");
    // The dev session keeps no name (an older account may have none either): no "Logged in as".
    await expect(page.getByRole("region", { name: "Account" })).not.toContainText("Logged in as");

    await page.getByRole("group", { name: "Theme" }).getByRole("radio", { name: "Dark" }).check();
    await expect(page.locator('[data-theme="dark"]').first()).toBeAttached();

    await language.getByRole("radio", { name: "العربية" }).check();
    await page.waitForURL(/\/ar\/teacher\/settings$/);
    expect(saved).toEqual([{ locale: "ar" }]);
    await expect(page.getByRole("heading", { level: 1, name: "الإعدادات" })).toBeVisible();
    await expect(
      page.getByRole("group", { name: "اللغة" }).getByRole("radio", { name: "العربية" }),
    ).toBeChecked();
    await expect(page.getByRole("combobox", { name: "المنطقة الزمنية" })).toContainText(
      "عمّان (GMT+3)",
    );
    await expect(page.getByRole("radio", { name: "داكن" })).toBeChecked();
  });

  test.describe("on a device in New York", () => {
    test.use({ timezoneId: "America/New_York" });

    test("saves the device's time zone and shows it", async ({ page }) => {
      await mockTeacher(page);
      let timeZone = "Asia/Amman";
      const sent: unknown[] = [];
      await page.route("**/api/v1/teacher/settings", (route) => {
        if (route.request().method() === "PATCH") {
          const body = route.request().postDataJSON() as { timeZone: string };
          sent.push(body);
          timeZone = body.timeZone;
        }
        return route.fulfill({
          json: { status: "success", settings: { locale: "en", timeZone } },
        });
      });
      await openSettings(page);
      await expect(page.getByRole("combobox", { name: "Time zone" })).toContainText("New York");
      // Once, not on every page
      await page.getByRole("link", { name: "Profile" }).first().click();
      await page.waitForURL(/\/teacher\/profile$/);
      expect(sent).toEqual([{ timeZone: "America/New_York" }]);
    });
  });

  test("keeps the language when it cannot be saved", async ({ page }) => {
    await mockTeacher(page, 500);
    await openSettings(page);

    await page.getByRole("radio", { name: "العربية" }).check();
    await expect(page.getByText("We couldn’t change the language.")).toBeVisible();
    await expect(page).toHaveURL(/\/en\/teacher\/settings$/);
    await expect(page.getByRole("radio", { name: "English" })).toBeChecked();
  });

  test("asks before logging out", async ({ page }) => {
    await mockTeacher(page);
    await openSettings(page);

    await page.getByRole("button", { name: "Log out" }).click();
    const dialog = page.getByRole("dialog", { name: "Log out?" });
    await expect(dialog).toContainText("Your profile, availability and sessions stay saved.");
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();

    await page.getByRole("button", { name: "Log out" }).click();
    await dialog.getByRole("button", { name: "Log out" }).click();
    await page.waitForURL(/\/en\/sign-in$/);
  });
});
