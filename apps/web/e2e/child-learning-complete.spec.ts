import { test, expect, type Page } from "@playwright/test";

// "Today's learning complete!" (Figma "Child World · 6–8", section 15), with synthetic data: the
// API answers are mocked. Calls the test does not answer get a 404.

const LAYLA = "c00000000000000000000001";

type Day = { done: boolean; streak?: number; gender?: "female" | "male" };

async function mockFamily(page: Page, { done, streak = 0, gender = "female" }: Day) {
  const child = {
    id: LAYLA,
    name: "Layla",
    gender,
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
        xp: { total: 1290, today: 50, dailyLimit: 100 },
        level: { name: "advanced", xp: 90, xpNeeded: 100 },
        streak: { current: streak, longest: streak, activeToday: streak > 0 },
        week: Array.from({ length: 7 }, (_, index) => ({
          date: `2026-12-${12 + index}`,
          active: index >= 7 - streak,
          xp: 0,
        })),
      },
    },
    [`/api/v1/consents/${LAYLA}`]: {
      consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }],
    },
    [`/api/v1/children/${LAYLA}/pin/verify`]: { ok: true },
    [`/api/v1/children/${LAYLA}/placement`]: { tracks: [] },
    "/api/v1/quran/ayat": { ayat: [] },
    [`/api/v1/children/${LAYLA}/today`]: {
      plan: {
        date: "2026-12-18",
        timeZone: "Asia/Amman",
        items: [
          { kind: "ayah", reasonRule: "continue_quran", surah: 112, ayah: 1, done: true },
          { kind: "ayah", reasonRule: "review_errors", surah: 112, ayah: 2, done },
        ],
      },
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

async function enterChildWorld(page: Page, locale: "en" | "ar") {
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page
    .getByRole("button", { name: locale === "en" ? "Start session" : "ابدأ الجلسة" })
    .click();
  await page
    .getByRole("link", { name: /Enter child interface|الدخول لواجهة الطفل/ })
    .first()
    .click();
  for (const key of ["1", "2", "3", "4"]) {
    await page.getByRole("button", { name: key, exact: true }).click();
  }
}

const SIZES = [
  { name: "desktop", width: 1440, height: 1024 },
  { name: "laptop", width: 1366, height: 680 },
  { name: "tablet", width: 1024, height: 768 },
  { name: "phone", width: 844, height: 390 },
];

test("celebrates the finished plan once, then opens the Space home", async ({ page }) => {
  await mockFamily(page, { done: true });
  await enterChildWorld(page, "en");
  await expect(page).toHaveURL(/\/en\/learning-complete$/, { timeout: 20000 });
  await expect(page.getByRole("heading", { name: "Today’s learning complete!" })).toBeVisible();
  await expect(page.locator(".cw-day-number > :last-child")).toHaveText("1,290");
  // The pet’s words pop in right after the count.
  await expect(page.locator(".cw-day-bubble")).toHaveCSS("opacity", "1", { timeout: 2000 });
  await expect(page.getByText("+50 XP earned today · see you tomorrow")).toBeVisible();

  await page.getByRole("link", { name: "Back to Space home" }).click();
  await expect(page).toHaveURL(/\/en\/today$/);
  await page.reload();
  await expect(page.getByText("My streak")).toBeVisible();
  await expect(page).toHaveURL(/\/en\/today$/);
});

test("comes after the streak when both are due", async ({ page }) => {
  await mockFamily(page, { done: true, streak: 5 });
  await enterChildWorld(page, "en");
  await expect(page).toHaveURL(/\/en\/streak$/, { timeout: 20000 });
  await page.getByRole("link", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/en\/learning-complete$/);
});

test("waits for the whole plan", async ({ page }) => {
  await mockFamily(page, { done: false });
  await enterChildWorld(page, "en");
  await expect(page).toHaveURL(/\/en\/today$/, { timeout: 20000 });
  await page.goto("/en/learning-complete");
  await expect(page).not.toHaveURL(/learning-complete/);
});

for (const locale of ["en", "ar"] as const) {
  test(`fits every size, ${locale}`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mockFamily(page, { done: true, gender: locale === "ar" ? "male" : "female" });
    await enterChildWorld(page, locale);
    await expect(page).toHaveURL(/\/learning-complete$/, { timeout: 20000 });
    const title = locale === "en" ? "Today’s learning complete!" : "أنهيتَ تعلّم اليوم!";
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    for (const { name, ...size } of SIZES) {
      await page.setViewportSize(size);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await expect(page.locator(".cw-day-action")).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".cw-day-bubble")).toBeInViewport({ ratio: 1 });
      const boxes = await page.evaluate(() =>
        [".cw-day-content", ".cw-day-xp", ".cw-day-action", ".cw-day-pet", ".cw-day-bubble"].map(
          (selector) => {
            const box = document.querySelector(selector)!.getBoundingClientRect();
            return `${selector} ${[box.left, box.top, box.width, box.height].map(Math.round).join()}`;
          },
        ),
      );
      info.annotations.push({ type: name, description: boxes.join(" | ") });
      await page.screenshot({ path: info.outputPath(`${name}.png`) });
    }
  });
}
