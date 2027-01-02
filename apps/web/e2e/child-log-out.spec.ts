import { test, expect, type Page } from "./test";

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

/** From now on the API's sign-in takes only this password, as it does for a real parent. */
async function takeOnly(page: Page, password: string) {
  await page.route("**/api/v1/auth/login", async (route) => {
    const body = route.request().postDataJSON() as { password: string };
    if (body.password !== password) {
      return route.fulfill({ status: 401, json: { message: "Invalid email or password" } });
    }
    return route.fulfill({
      json: { token: "another-token", user: { id: "e2e-parent-0001", role: "parent" } },
    });
  });
}

// Figma "Parent Dashboard", section 16, and "Child World · 6–8", section 0l.
test.describe("Return to Dashboard", () => {
  test("asks for the parent's password, then opens the dashboard", async ({ page }) => {
    await mockFamily(page);
    await openSpaceHome(page, "en", "Start session");
    await takeOnly(page, "synthetic-right-1");

    const chip = page.getByRole("button", { name: "Layla’s menu" });
    await chip.click();
    const item = page.getByRole("button", { name: /Return to Dashboard/ });
    await item.focus();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("button", { name: "Log Out" })).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");

    const gate = page.getByRole("dialog", { name: "Return to Dashboard" });
    const field = gate.getByLabel("Parent password", { exact: true });
    await expect(field).toBeFocused();
    await expect(gate.getByRole("button", { name: "Confirm" })).toBeDisabled();

    // Escape keeps the child in their world, and focus goes back to the chip.
    await page.keyboard.press("Escape");
    await expect(gate).toBeHidden();
    await expect(chip).toBeFocused();
    await expect(page).toHaveURL(/\/en\/today$/);

    await chip.click();
    await item.click();
    await field.fill("synthetic-wrong");
    await page.keyboard.press("Enter");
    await expect(gate.getByText("That password isn’t right. 4 tries left.")).toBeVisible();
    await expect(field).toHaveValue("");
    await expect(field).toBeFocused();

    await field.fill("synthetic-right-1");
    await gate.getByRole("button", { name: "Confirm" }).click();
    await expect(page.getByRole("dialog", { name: "Unlocked!" })).toContainText("Opening…");
    await expect(page).toHaveURL(new RegExp(`/en/dashboard\\?child=${LAYLA}$`));
  });

  test("Arabic: five wrong passwords lock it, also after closing it", async ({ page }) => {
    await mockFamily(page);
    await openSpaceHome(page, "ar", "ابدأ الجلسة");
    await takeOnly(page, "synthetic-right-1");

    const chip = page.getByRole("button", { name: "قائمة Layla" });
    const item = page.getByRole("button", { name: /العودة إلى لوحة التحكم/ });
    await chip.click();
    await item.click();
    const gate = page.getByRole("dialog", { name: "العودة إلى لوحة التحكم" });
    const field = gate.getByLabel("كلمة مرور ولي الأمر", { exact: true });
    for (const left of ["بقيت 4 محاولات", "بقيت 3 محاولات", "بقيت محاولتان", "بقيت محاولة واحدة"]) {
      await field.fill("synthetic-wrong");
      await page.keyboard.press("Enter");
      await expect(gate.getByText(left)).toBeVisible();
    }
    await field.fill("synthetic-wrong");
    await page.keyboard.press("Enter");
    await expect(gate.getByRole("alert")).toHaveText("محاولات كثيرة");
    await expect(gate.getByRole("timer")).toContainText(/0:5\d|1:00/);
    await expect(field).toBeDisabled();

    await gate.getByRole("button", { name: "إلغاء" }).click();
    await expect(gate).toBeHidden();
    await chip.click();
    await item.click();
    await expect(gate.getByRole("alert")).toHaveText("محاولات كثيرة");
    await expect(page).toHaveURL(/\/ar\/today$/);
  });

  test("the PIN page's logo asks for the password too, and keeps its digits", async ({ page }) => {
    await mockFamily(page);
    await openSpaceHome(page, "en", "Start session");
    await takeOnly(page, "synthetic-2580");

    await page.getByRole("button", { name: "Layla’s menu" }).click();
    await page.getByRole("button", { name: "Log Out" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Log Out" }).click();
    await expect(page).toHaveURL(/\/en\/child-pin$/);

    const logo = page.getByRole("button", { name: "Return to Dashboard" });
    await logo.click();
    const gate = page.getByRole("dialog", { name: "Return to Dashboard" });
    const field = gate.getByLabel("Parent password", { exact: true });
    await expect(field).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(gate).toBeHidden();
    await expect(logo).toBeFocused();
    await expect(page).toHaveURL(/\/en\/child-pin$/);

    // Typed key by key: the digits go to the password, not to the child's PIN behind it.
    await logo.click();
    await page.keyboard.type("synthetic-2580");
    await expect(field).toHaveValue("synthetic-2580");
    await expect(page.locator(".cw-pin-dot[data-state=filled]")).toHaveCount(0);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/en/dashboard\\?child=${LAYLA}$`));
  });
});

// Size Compact of CW/Parent gate dialog: the phone held sideways, 844×390.
test.describe("Return to Dashboard on a phone", () => {
  for (const [locale, start, menu, item, hint, body] of [
    [
      "en",
      "Start session",
      "Layla’s menu",
      /Return to Dashboard/,
      /you use to sign in/,
      /^Grown-ups only/,
    ],
    ["ar", "ابدأ الجلسة", "قائمة Layla", /العودة إلى لوحة التحكم/, /تدخلون بها/, /^للكبار فقط/],
  ] as const) {
    test(`${locale}: the locked pop-up fits with no scrolling`, async ({ page }) => {
      await mockFamily(page);
      await openSpaceHome(page, locale, start);
      await takeOnly(page, "synthetic-right-1");
      await page.setViewportSize({ width: 844, height: 390 });

      await page.getByRole("button", { name: menu }).click();
      const entry = page.getByRole("button", { name: item });
      // The hint under the name stays on one line, inside the item.
      expect(await entry.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(
        0,
      );
      await entry.click();

      const gate = page.getByRole("dialog");
      const field = gate.getByRole("textbox");
      await expect(gate.getByText(body)).toBeVisible();
      await expect(gate.getByText(hint)).toBeVisible();
      for (let tries = 0; tries < 5; tries += 1) {
        await expect(field).toHaveValue("");
        await field.fill("synthetic-wrong");
        await page.keyboard.press("Enter");
      }
      await expect(gate.getByRole("alert")).toBeVisible();
      await expect(gate.getByText(body)).toBeHidden();
      await expect(gate.getByText(hint)).toBeHidden();
      expect(await gate.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
    });
  }
});

// The parent's pages stay closed from the moment the PIN page opens until the parent gate accepts.
for (const [locale, start, menu, logOutText, gateName, field] of [
  ["en", "Start session", "Layla’s menu", "Log Out", "Return to Dashboard", "Parent password"],
  [
    "ar",
    "ابدأ الجلسة",
    "قائمة Layla",
    "تسجيل الخروج",
    "العودة إلى لوحة التحكم",
    "كلمة مرور ولي الأمر",
  ],
] as const) {
  test.describe(`${locale}: a device in a child's hands`, () => {
    const at = (path: string) => new RegExp(`/${locale}${path}$`);
    const greeting = (page: Page) => page.getByRole("heading", { level: 1, name: /Layla/ });

    /** Logs the child out, which ends on their PIN page. */
    async function logOut(page: Page) {
      await page.getByRole("button", { name: menu }).click();
      await page.getByRole("button", { name: logOutText }).click();
      await page.getByRole("dialog").getByRole("button", { name: logOutText }).click();
      await expect(page).toHaveURL(at("/child-pin"));
    }

    test("a typed address stays in the child's world", async ({ page }) => {
      await mockFamily(page);
      await openSpaceHome(page, locale, start);
      for (const path of ["", "/dashboard", "/dashboard/subscription/plans", "/profiles"]) {
        await page.goto(`/${locale}${path}`);
        await expect(page).toHaveURL(at("/today"));
        await expect(page.getByRole("button", { name: menu })).toBeVisible();
      }
    });

    test("Back never opens the dashboard", async ({ page }) => {
      await mockFamily(page);
      await openSpaceHome(page, locale, start);
      await page.goBack();
      await expect(page).toHaveURL(at("/child-pin"));
      await expect(greeting(page)).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(at("/child-pin"));
      await expect(greeting(page)).toBeVisible();
    });

    test("after Log Out only the parent's password opens the dashboard", async ({ page }) => {
      await mockFamily(page);
      await openSpaceHome(page, locale, start);
      await takeOnly(page, "synthetic-right-1");
      await logOut(page);

      for (const path of ["", "/dashboard", "/today", "/child-pin"]) {
        await page.goto(`/${locale}${path}`);
        await expect(page).toHaveURL(at("/child-pin"));
        await expect(greeting(page)).toBeVisible();
      }
      await page.reload();
      await expect(greeting(page)).toBeVisible();
      const tab = await page.context().newPage();
      await mockFamily(tab);
      await tab.goto(`/${locale}/dashboard`);
      await expect(tab).toHaveURL(at("/child-pin"));
      await expect(greeting(tab)).toBeVisible();
      await tab.close();

      await page.getByRole("button", { name: gateName }).click();
      await page.getByRole("dialog").getByLabel(field, { exact: true }).fill("synthetic-right-1");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(at(`/dashboard\\?child=${LAYLA}`));
      // The device is the parent's again, also at a typed address
      await page.goto(`/${locale}`);
      await expect(page).toHaveURL(at(`/dashboard\\?child=${LAYLA}`));
    });

    test("the PIN page closes the dashboard before any PIN is typed", async ({ page }) => {
      await mockFamily(page);
      await page.goto(`/${locale}/dev/session`);
      await page.getByRole("textbox").fill("e2e-parent");
      await page.getByRole("button", { name: start }).click();
      await page
        .getByRole("link", { name: /Enter child interface|الدخول لواجهة الطفل/ })
        .first()
        .click();
      await expect(greeting(page)).toBeVisible();
      await page.goto(`/${locale}/dashboard`);
      await expect(page).toHaveURL(at("/child-pin"));
      await page.goBack();
      await expect(page).toHaveURL(at("/child-pin"));
      await expect(greeting(page)).toBeVisible();
    });

    test("a child the plan locks meanwhile meets the parent gate", async ({ page }) => {
      await mockFamily(page);
      await openSpaceHome(page, locale, start);
      await takeOnly(page, "synthetic-right-1");
      await page.route(`**/api/v1/children/${LAYLA}/placement`, (route) =>
        route.fulfill({ status: 409, json: { message: "Locked", error: "child_locked" } }),
      );
      await page.route("**/api/v1/families/me/plan", (route) =>
        route.fulfill({
          json: {
            status: "success",
            plan: { key: "free", name: { en: "Free", ar: "مجانية" } },
            limits: {
              children: 0,
              oneToOne: 0,
              groupSessions: 0,
              levelUp: false,
              teacherReview: false,
              placementTest: true,
            },
            canAddChild: false,
            canBookFor: [],
            lockedChildren: [LAYLA],
          },
        }),
      );
      await page.goto(`/${locale}/today`);
      await expect(page).toHaveURL(at("/child-pin"));

      // Closing the pop-up is no way out, and it opens again
      const gate = page.getByRole("dialog", { name: gateName });
      await expect(gate).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(gate).toBeHidden();
      await expect(page).toHaveURL(at("/child-pin"));
      await page.getByRole("main").getByRole("button", { name: gateName }).click();
      await gate.getByLabel(field, { exact: true }).fill("synthetic-right-1");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/${locale}/dashboard`));
    });
  });
}
