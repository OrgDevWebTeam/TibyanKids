import { test, expect, type Page } from "@playwright/test";

// The child's way out (Figma "Child World · 6–8", section 9c) with synthetic data: the API answers
// are mocked, so the Space home can be shown without a real child. Calls the test does not answer
// get a 404.

const LAYLA = "c00000000000000000000001";

/** The family's API: Layla (with a PIN and consent) and an empty day. */
async function mockFamily(page: Page) {
  const answers: Record<string, object> = {
    "/api/v1/auth/login": {
      token: "e2e-parent-token",
      user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
      family: { id: "f00000000000000000000001" },
    },
    "/api/v1/children": {
      children: [
        {
          id: LAYLA,
          name: "Layla",
          gender: "female",
          dateOfBirth: "2019-05-01T00:00:00.000Z",
          ageBand: "6-8",
          status: "active",
          hasPin: true,
        },
      ],
    },
    [`/api/v1/consents/${LAYLA}`]: {
      consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }],
    },
    [`/api/v1/children/${LAYLA}/pin/verify`]: { ok: true },
    [`/api/v1/children/${LAYLA}/placement`]: { tracks: [] },
    "/api/v1/quran/ayat": { ayat: [] },
    [`/api/v1/children/${LAYLA}/today`]: {
      plan: { date: "2026-12-11", timeZone: "Asia/Amman", items: [] },
    },
  };
  await page.route("**/api/v1/**", async (route) => {
    const answer = answers[new URL(route.request().url()).pathname];
    if (answer) return route.fulfill({ json: { status: "success", ...answer } });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  // Layla's pet is the cat on this device, so her day opens on the Space home.
  await page.addInitScript((child) => {
    localStorage.setItem("tibyan.pets.v1", JSON.stringify({ [child]: "cat" }));
  }, LAYLA);
}

/** Signs the synthetic parent in and opens Layla's world with her PIN. */
async function openSpaceHome(page: Page, locale: "en" | "ar", start: string) {
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: start }).click();
  // The dashboard's "Enter child interface" opens Layla's PIN screen.
  await page
    .getByRole("link", { name: /Enter child interface|الدخول لواجهة الطفل/ })
    .first()
    .click();
  for (const key of ["1", "2", "3", "4"]) {
    await page.getByRole("button", { name: key, exact: true }).click();
  }
  await expect(page).toHaveURL(new RegExp(`/${locale}/today$`), { timeout: 20000 });
}

test.describe("Child log out", () => {
  test("asks first, says goodbye, then opens the child's PIN screen", async ({ page }) => {
    await mockFamily(page);
    await openSpaceHome(page, "en", "Start session");

    const chip = page.getByRole("button", { name: "Layla’s menu" });
    await expect(chip).toHaveAttribute("aria-expanded", "false");
    await chip.click();
    await expect(chip).toHaveAttribute("aria-expanded", "true");
    await page.getByRole("button", { name: "Log Out" }).click();

    // Staying closes the dialog and gives focus back to the chip.
    const dialog = page.getByRole("dialog", { name: "Are you sure you want to log out?" });
    await expect(dialog).toContainText(
      "You’ll need your PIN to come back in. See you soon, Layla!",
    );
    await dialog.getByRole("button", { name: "Stay In" }).click();
    await expect(dialog).toBeHidden();
    await expect(chip).toBeFocused();
    await expect(page).toHaveURL(/\/en\/today$/);

    await chip.click();
    await page.getByRole("button", { name: "Log Out" }).click();
    await dialog.getByRole("button", { name: "Log Out" }).click();
    const goodbye = page.getByRole("dialog", { name: "See you soon, Layla!" });
    await expect(goodbye).toContainText("You logged out. Enter your PIN to come back.");
    await expect(goodbye.getByRole("heading")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(goodbye).toBeVisible();

    // The PIN screen of the same child, and the way back goes past her world.
    await expect(page).toHaveURL(/\/en\/child-pin$/);
    await expect(page.getByRole("heading", { level: 1, name: "Hi, Layla!" })).toBeVisible();
  });

  test("the menu closes on Escape and on a tap outside", async ({ page }) => {
    await mockFamily(page);
    await openSpaceHome(page, "en", "Start session");

    const chip = page.getByRole("button", { name: "Layla’s menu" });
    const logOut = page.getByRole("button", { name: "Log Out" });
    await chip.click();
    await expect(logOut).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(logOut).toBeHidden();
    await expect(chip).toBeFocused();

    await chip.click();
    await expect(logOut).toBeVisible();
    await page.mouse.click(640, 60);
    await expect(logOut).toBeHidden();
  });

  test("Arabic: the menu opens under the chip, on the right", async ({ page }) => {
    await mockFamily(page);
    await openSpaceHome(page, "ar", "ابدأ الجلسة");

    const chip = page.getByRole("button", { name: "قائمة Layla" });
    await chip.click();
    const logOut = page.getByRole("button", { name: "تسجيل الخروج" });
    const chipBox = await chip.boundingBox();
    const menuBox = await logOut.locator("..").boundingBox();
    expect(chipBox && menuBox && menuBox.x + menuBox.width - (chipBox.x + chipBox.width)).toBe(0);

    await logOut.click();
    const dialog = page.getByRole("dialog", { name: "هل أنت متأكد أنك تريد تسجيل الخروج؟" });
    await dialog.getByRole("button", { name: "تسجيل الخروج" }).click();
    await expect(page.getByRole("dialog", { name: /نراك قريبًا/ })).toBeVisible();
    await expect(page).toHaveURL(/\/ar\/child-pin$/);
    await expect(page.getByRole("heading", { level: 1, name: /مرحبًا يا/ })).toBeVisible();
  });
});
