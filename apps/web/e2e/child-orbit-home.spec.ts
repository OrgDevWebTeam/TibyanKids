import { test, expect, type Page } from "@playwright/test";

// The Space homes of ages 9–11 and 12–14 (Figma "Child World · 6–8", sections "5· home space 9-11"
// and "14· Space home 12–14 · planet map") and the bar above them, with synthetic data: the API answers are mocked. Calls the test does not answer get a 404.

const LAYLA = "c00000000000000000000001";

/** The family's API: Layla with a PIN and consent, and one Future skills story today. */
async function mockFamily(page: Page, ageBand: string, more: Record<string, object> = {}) {
  const child = {
    id: LAYLA,
    name: "Layla",
    level: "intermediate",
    gender: "female",
    dateOfBirth: "2016-05-01T00:00:00.000Z",
    ageBand,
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
        xp: { total: 1240, today: 0, dailyLimit: 150 },
        level: { name: "intermediate", xp: 15, xpNeeded: 60 },
        streak: { current: 5, best: 5 },
        badges: [],
      },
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
    ...more,
  };
  await page.route("**/api/v1/**", async (route) => {
    const answer = answers[new URL(route.request().url()).pathname];
    if (answer) return route.fulfill({ json: { status: "success", ...answer } });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  // Layla's pet is the cat on this device, so her day opens on the Space home.
  await page.addInitScript((id) => {
    localStorage.setItem("tibyan.pets.v1", JSON.stringify({ [id]: "cat" }));
  }, LAYLA);
}

/** Signs the synthetic parent in and opens Layla's world with her PIN. */
async function openSpaceHome(page: Page, locale: "en" | "ar", start: string) {
  await page.clock.install();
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
  // Keep the PIN flow, but advance through its welcome animation on the test clock.
  await expect(page.locator(".cw-pin-orbit")).toBeAttached();
  await page.clock.fastForward(3600);
  await expect(page).toHaveURL(new RegExp(`/${locale}/today$`), { timeout: 20000 });
}

test.describe("Space home, ages 9–11", () => {
  test.use({ viewport: { width: 1440, height: 1024 } });

  test("flies the rocket to a planet, then offers what the planet has", async ({ page }) => {
    await mockFamily(page, "9-11");
    await openSpaceHome(page, "en", "Start session");
    await expect(page.locator(".cw-orbit-stage")).toBeVisible();

    // The planets drift, so the test presses them with the keyboard.
    const quran = page.getByRole("button", { name: "Quran", exact: true });
    await quran.press("Enter");
    await expect(page.locator(".cw-orbit-flying")).toBeVisible();
    const open = page.getByRole("button", { name: "Continue", exact: true });
    await expect(open).toBeFocused();
    await expect(quran).toHaveAttribute("aria-expanded", "true");

    // Escape lets go of the planet. The Character planet opens on its own lessons, as the
    // Arabic and Faith planets do.
    await page.keyboard.press("Escape");
    await expect(open).toBeHidden();
    await expect(quran).toBeFocused();
    await page.getByRole("button", { name: "Manners", exact: true }).press("Enter");
    await expect(page.locator(".cw-orbit-continue")).toContainText("Manners planet");
    await expect(open).toBeVisible();

    await quran.press("Enter");
    await open.click();
    await expect(page).toHaveURL(/\/en\/quran/);
  });

  test("says which lesson the child is on, and rings a planet that is all done", async ({
    page,
  }) => {
    await mockFamily(page, "9-11", {
      [`/api/v1/children/${LAYLA}/planet-progress`]: {
        progress: {
          character: { completed: 4, total: 4 },
          faith: { completed: 2, total: 5 },
          story: { completed: 0, total: 0 },
        },
      },
    });
    await openSpaceHome(page, "en", "Start session");
    const character = page.getByRole("button", { name: "Manners", exact: true });
    await expect(character).toHaveAccessibleDescription("100% complete");
    await expect(page.locator(".cw-orbit-done")).toHaveCount(1);
    await expect(page.locator('[data-planet="manners"] .cw-orbit-done')).toBeVisible();

    await page.getByRole("button", { name: "Faith", exact: true }).press("Enter");
    await expect(page.locator(".cw-orbit-continue")).toContainText("Lesson 3 of 5");
  });

  for (const [locale, start] of [
    ["en", "Start session"],
    ["ar", "ابدأ الجلسة"],
  ] as const) {
    test(`keeps the drifting planets clear of one another on every screen, ${locale}`, async ({
      page,
    }) => {
      await mockFamily(page, "9-11");
      await openSpaceHome(page, locale, start);
      const stage = page.locator(".cw-orbit-stage");
      await expect(stage).toBeVisible();
      // The design's three frames, a laptop's browser, a low window and a small phone
      for (const [width, height] of [
        [1440, 1024],
        [1366, 650],
        [1280, 560],
        [1024, 768],
        [844, 390],
        [667, 375],
      ] as const) {
        await page.setViewportSize({ width, height });
        // One whole turn: every name tag against the other planets' tags, words and pieces
        const touching = () =>
          stage.evaluate((element) => {
            const drift = element.getAnimations()[0];
            drift.pause();
            const planets = [...element.querySelectorAll(".cw-orbit-planet")];
            const found = new Set<string>();
            for (let turn = 0; turn < 72; turn += 1) {
              drift.currentTime = (turn * 60_000) / 72;
              for (const planet of planets) {
                const tag = planet.querySelector(".cw-orbit-tag")!.getBoundingClientRect();
                for (const other of planets) {
                  if (other === planet) continue;
                  for (const part of other.querySelectorAll(
                    ".cw-orbit-tag, .cw-art-word, .cw-art-piece",
                  )) {
                    const box = part.getBoundingClientRect();
                    // A word's line is taller than its letters
                    const air = part.matches(".cw-art-word") ? box.height / 5 : 0;
                    if (
                      tag.left < box.right &&
                      tag.right > box.left &&
                      tag.top < box.bottom - air &&
                      tag.bottom > box.top + air
                    ) {
                      found.add(`${planet.textContent} on ${other.textContent}`);
                    }
                  }
                }
              }
            }
            drift.play();
            return [...found];
          });
        // The planets take their new size just after the window does
        await expect.poll(touching, `${width}×${height}`).toEqual([]);
      }
    });
  }

  test("shows the empty level before placement or teacher assignment", async ({ page }) => {
    await mockFamily(page, "9-11", {
      [`/api/v1/children/${LAYLA}`]: {
        child: {
          id: LAYLA,
          name: "Layla",
          dateOfBirth: "2016-05-01T00:00:00.000Z",
          status: "active",
          ageBand: "9-11",
          level: null,
        },
      },
    });
    await openSpaceHome(page, "en", "Start session");
    await expect(page.getByRole("button", { name: "Layla’s menu" })).toContainText(
      "Not assigned yet",
    );
    await expect(page.getByText("Intermediate")).toHaveCount(0);
  });

  test("shows the level, XP and streak, and switches the language", async ({ page }) => {
    await mockFamily(page, "9-11");
    await openSpaceHome(page, "en", "Start session");
    await expect(page.getByRole("button", { name: "Layla’s menu" })).toContainText("Intermediate");
    await expect(page.getByText("1,240 XP")).toBeVisible();
    await expect(page.getByText("5 days")).toBeVisible();

    await page.getByRole("link", { name: "العربية", exact: true }).click();
    await expect(page).toHaveURL(/\/ar\/today$/);
    await expect(page.getByText("متوسط", { exact: true })).toBeVisible();
    await expect(page.getByText("1,240 XP")).toBeVisible();
    await expect(page.getByText("5 أيام")).toBeVisible();
  });

  test("keeps the journey map for ages 6–8", async ({ page }) => {
    await mockFamily(page, "6-8");
    await openSpaceHome(page, "en", "Start session");
    await expect(page.getByText("5 days")).toBeVisible();
    await expect(page.locator(".cw-orbit-stage")).toHaveCount(0);
    // Nothing done, or no progress from the API: no ring. The Story planet has its puzzle pieces.
    await expect(page.locator(".cw-journey-progress")).toHaveCount(0);
    await expect(page.locator('[data-planet="story"] .cw-art-piece')).toHaveCount(3);
  });

  test("rings the planets of the journey map with their progress", async ({ page }) => {
    const all = { items: 2, done: 2, tries: 2 };
    await mockFamily(page, "6-8", {
      [`/api/v1/children/${LAYLA}/arabic/progress`]: {
        progress: { letters: all, words: all, meanings: all },
      },
      [`/api/v1/children/${LAYLA}/quran-progress`]: {
        progress: {
          current: null,
          waitingForTeacher: 0,
          surahs: [
            { surah: 108, name: null, status: "memorized", ayat: 3, ayatMemorized: 3 },
            { surah: 112, name: null, status: "in_progress", ayat: 2, ayatMemorized: 0 },
          ],
        },
      },
    });
    await openSpaceHome(page, "en", "Start session");
    // The Manners words follow a circle, in the map's own order.
    await expect(page.locator("[data-planet=manners] textPath")).toHaveText([
      "Respect",
      "Kindness",
      "Honest",
    ]);
    const quran = page.getByRole("button", { name: "Quran", exact: true });
    await expect(quran).toHaveAccessibleDescription("60% complete");
    await expect(page.locator('[data-planet="quran"] .cw-journey-percent')).toHaveText("60%");
    // The rocket is by Arabic, which is all done: its full ring shows once the rocket leaves.
    const arabic = page.locator('[data-planet="arabic"]');
    await expect(arabic.locator(".cw-journey-progress")).toHaveCount(0);
    await quran.click();
    await expect(quran).toHaveAttribute("aria-current", "location", { timeout: 10000 });
    await expect(arabic).toHaveAttribute("data-progress", "100");
    await expect(arabic.locator(".cw-journey-percent")).toHaveCount(0);
    await expect(page.locator('[data-planet="quran"] .cw-journey-progress')).toHaveCount(0);
  });
});

test.describe("Space home, ages 12–14", () => {
  test.use({ viewport: { width: 1440, height: 1024 } });

  const progress = {
    [`/api/v1/children/${LAYLA}/planet-progress`]: {
      progress: {
        story: { completed: 2, total: 5 },
        character: { completed: 0, total: 3 },
        faith: { completed: 2, total: 2 },
      },
    },
  };

  test("shows the planet map with each planet's progress", async ({ page }) => {
    await mockFamily(page, "12-14", progress);
    await openSpaceHome(page, "en", "Start session");
    await expect(page.locator(".cw-map-stage")).toBeVisible();
    await expect(page.locator(".cw-map-lines line")).toHaveCount(5);
    await expect(page.locator('[data-planet="story"] .cw-journey-percent')).toHaveText("40%");
    await expect(page.locator('[data-planet="faith"]')).toHaveAttribute("data-progress", "100");
    await expect(page.locator('[data-planet="manners"] .cw-journey-progress')).toHaveCount(0);

    // A tap chooses the planet and offers what it has; Escape lets go of it.
    const quran = page.getByRole("button", { name: "Quran", exact: true });
    await quran.click();
    const open = page.getByRole("button", { name: "Continue", exact: true });
    await expect(open).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(open).toBeHidden();
    await expect(quran).toBeFocused();
    await quran.click();
    await open.click();
    await expect(page).toHaveURL(/\/en\/quran/);
  });

  test("flies the rocket from the middle of the map to a planet, and keeps it there", async ({
    page,
  }) => {
    await mockFamily(page, "12-14", progress);
    await openSpaceHome(page, "en", "Start session");
    const rocket = page.locator(".cw-map-rocket");
    await expect(rocket).toBeVisible();
    await expect(rocket).not.toHaveAttribute("data-parked");

    await page.getByRole("button", { name: "Faith", exact: true }).click();
    await expect(page.locator(".cw-orbit-flying")).toBeVisible();
    await expect(page.locator(".cw-orbit-continue")).toHaveCount(0);
    await expect(rocket).toHaveAttribute("data-parked", "faith");
    await expect(page.locator(".cw-orbit-flying")).toHaveCount(0);
    await expect(page.locator(".cw-orbit-continue")).toBeVisible();

    // The next flight leaves from there, and there is still one rocket.
    await page.getByRole("button", { name: "Story", exact: true }).click();
    await expect(page.locator(".cw-orbit-flying")).toBeVisible();
    await expect(rocket).toHaveCount(0);
    await expect(rocket).toHaveAttribute("data-parked", "story");

    await page.reload();
    await expect(rocket).toHaveAttribute("data-parked", "story");
  });

  test("mirrors the planet map in Arabic", async ({ page }) => {
    await mockFamily(page, "12-14", progress);
    await openSpaceHome(page, "en", "Start session");
    await page.getByRole("link", { name: "العربية", exact: true }).click();
    await expect(page).toHaveURL(/\/ar\/today$/);
    const story = await page.locator('[data-planet="story"]').boundingBox();
    const manners = await page.locator('[data-planet="manners"]').boundingBox();
    expect(story!.x).toBeGreaterThan(manners!.x);
  });
});
