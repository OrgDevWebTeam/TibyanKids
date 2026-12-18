import { test, expect, type Page } from "@playwright/test";

// The streak celebration (Figma "Child World · 6–8", section "10· Streak celebration"), with
// synthetic data: the API answers are mocked. Calls the test does not answer get a 404.

const LAYLA = "c00000000000000000000001";

/** Friday 2026-12-18 is today; the last `active` days are done. */
function lastDays(active: number) {
  return Array.from({ length: 7 }, (_, index) => ({
    date: `2026-12-${12 + index}`,
    active: index >= 7 - active,
    xp: 0,
  }));
}

async function mockFamily(page: Page, streak: number, activeToday = true) {
  const child = {
    id: LAYLA,
    name: "Layla",
    gender: "female",
    dateOfBirth: "2019-05-01T00:00:00.000Z",
    ageBand: "6-8",
    avatarId: "girl-17",
    hasPhoto: false,
    status: "active",
    hasPin: true,
  };
  const answers: Record<string, object> = {
    "/api/v1/auth/login": {
      token: "e2e-parent-token",
      user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
      family: { id: "f00000000000000000000001" },
    },
    "/api/v1/children": { children: [child] },
    [`/api/v1/children/${LAYLA}`]: { child },
    [`/api/v1/children/${LAYLA}/rewards`]: {
      rewards: {
        xp: { total: 240, today: 20, dailyLimit: 100 },
        level: { name: "intermediate", xp: 40, xpNeeded: 100 },
        streak: { current: streak, longest: Math.max(streak, 9), activeToday },
        week: lastDays(Math.min(streak, 7)),
      },
    },
    [`/api/v1/consents/${LAYLA}`]: {
      consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }],
    },
    [`/api/v1/children/${LAYLA}/pin/verify`]: { ok: true },
    [`/api/v1/children/${LAYLA}/placement`]: { tracks: [] },
    "/api/v1/quran/ayat": { ayat: [] },
    [`/api/v1/children/${LAYLA}/today`]: {
      plan: { date: "2026-12-18", timeZone: "Asia/Amman", items: [] },
    },
  };
  await page.route("**/api/v1/**", async (route) => {
    const answer = answers[new URL(route.request().url()).pathname];
    if (answer) return route.fulfill({ json: { status: "success", ...answer } });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.addInitScript((id) => {
    localStorage.setItem("tibyan.pets.v1", JSON.stringify({ [id]: "cat" }));
  }, LAYLA);
}

async function enterChildWorld(page: Page, locale: "en" | "ar", start: string) {
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: start }).click();
  await page
    .getByRole("link", { name: /Enter child interface|الدخول لواجهة الطفل/ })
    .first()
    .click();
  for (const key of ["1", "2", "3", "4"]) {
    await page.getByRole("button", { name: key, exact: true }).click();
  }
}

const noOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

const SIZES = [
  { name: "desktop", width: 1440, height: 1024 },
  { name: "laptop", width: 1366, height: 680 },
  { name: "tablet", width: 1024, height: 768 },
  { name: "phone", width: 844, height: 390 },
];

test("celebrates the day once, then opens the Space home", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1024 });
  await mockFamily(page, 5);
  await enterChildWorld(page, "en", "Start session");
  await expect(page).toHaveURL(/\/en\/streak$/, { timeout: 20000 });
  await expect(page.getByRole("heading", { name: "5 days in a row!" })).toBeVisible();
  await expect(page.getByText("Best streak: 9 days")).toBeVisible();
  await expect(page.getByText("Friday: done")).toBeAttached();
  await expect(page.locator(".cw-streak-dot.is-done")).toHaveCount(5);
  await expect(page.locator(".cw-streak-dot.is-next")).toHaveCount(1);
  await expect(page.locator(".cw-streak-week")).toContainText("+20");

  await page.getByRole("link", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/en\/today$/);
  await page.reload();
  await expect(page.getByText("My streak")).toBeVisible();
  await expect(page).toHaveURL(/\/en\/today$/);
});

test("opens the home as usual before anything is done today", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1024 });
  await mockFamily(page, 4, false);
  await enterChildWorld(page, "en", "Start session");
  await expect(page).toHaveURL(/\/en\/today$/, { timeout: 20000 });
});

for (const locale of ["en", "ar"] as const) {
  for (const streak of [5, 14]) {
    test(`fits every size, ${streak} days, ${locale}`, async ({ page }, info) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width: 1440, height: 1024 });
      await mockFamily(page, streak);
      await enterChildWorld(page, locale, locale === "en" ? "Start session" : "ابدأ الجلسة");
      await expect(page).toHaveURL(/\/streak$/, { timeout: 20000 });
      const title = {
        en: { 5: "5 days in a row!", 14: "14-day streak!" },
        ar: { 5: "5 أيام متتالية!", 14: "سلسلة 14 يومًا!" },
      }[locale][streak as 5 | 14];
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      if (locale === "ar") {
        await expect(
          page.getByText(streak === 5 ? "استمري يا بطلة!" : "لقد أبدعتِ!"),
        ).toBeVisible();
      }
      for (const { name, ...size } of SIZES) {
        await page.setViewportSize(size);
        expect(await noOverflow(page)).toBe(true);
        if (name !== "phone") {
          // The button shows without scrolling, except in the design's tall phone frame.
          await expect(page.locator(".cw-streak-action")).toBeInViewport({ ratio: 1 });
        }
        await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true });
      }
    });
  }
}
