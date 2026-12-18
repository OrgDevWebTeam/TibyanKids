import { test, expect, type Page } from "@playwright/test";

// Today's missions of a child (Figma "Child World · 6–8", section "6 · Mission flow"): Done, the
// check mark, "Great job!" and the pet's meal. Synthetic data: the API answers are mocked, with the
// fields asked from the API on 16/12 (`childDoneAt`, `meals`, `done`) and without them.

const LAYLA = "c00000000000000000000001";
const TASK = "a00000000000000000000001";

async function mockFamily(page: Page, { ready }: { ready: boolean }) {
  const child = {
    id: LAYLA,
    name: "Layla",
    gender: "female",
    dateOfBirth: "2016-05-01T00:00:00.000Z",
    ageBand: "9-11",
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
        level: { name: "intermediate" },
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
      plan: {
        date: "2026-12-16",
        timeZone: "Asia/Amman",
        items: [
          {
            kind: "content",
            reasonRule: "resume_lesson",
            contentId: "b00000000000000000000001",
            title: "Test story",
            type: "story",
            domain: "character",
            estimatedMinutes: 5,
            ...(ready ? { done: false } : {}),
          },
        ],
      },
    },
    [`/api/v1/children/${LAYLA}/tasks`]: {
      tasks: [
        {
          id: TASK,
          status: "pending",
          assignedAt: new Date().toISOString(),
          completedAt: null,
          task: { title: "Good habit", description: "Say hello to a neighbour" },
          observation: null,
          ...(ready ? { childDoneAt: null } : {}),
        },
      ],
      ...(ready ? { meals: { eaten: 2, total: 3 } } : {}),
    },
    ...(ready
      ? {
          [`/api/v1/children/${LAYLA}/tasks/${TASK}/done`]: {
            childDoneAt: new Date().toISOString(),
            meals: { eaten: 3, total: 3 },
          },
        }
      : {}),
  };
  await page.route("**/api/v1/**", async (route) => {
    const answer = answers[new URL(route.request().url()).pathname];
    if (answer) return route.fulfill({ json: { status: "success", ...answer } });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.addInitScript((id) => {
    localStorage.setItem("tibyan.pets.v1", JSON.stringify({ [id]: "cat" }));
    localStorage.setItem("tibyan.home.v1", JSON.stringify({ greeted: { [id]: true } }));
  }, LAYLA);
}

async function openSpaceHome(page: Page, locale: "en" | "ar", start: string) {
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
  await expect(page).toHaveURL(new RegExp(`/${locale}/today$`), { timeout: 20000 });
}

const shot = (page: Page, name: string) =>
  process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined;

for (const [size, viewport] of Object.entries({
  desktop: { width: 1440, height: 1024 },
  tablet: { width: 1024, height: 768 },
  phone: { width: 844, height: 390 },
})) {
  for (const locale of ["en", "ar"] as const) {
    test(`Done feeds the pet · ${size} · ${locale}`, async ({ page }) => {
      const words =
        locale === "en"
          ? { start: "Start session", tasks: /^Tasks/, done: /^Done: /, isDone: "Good habit, done" }
          : { start: "ابدأ الجلسة", tasks: /^المهام/, done: /^تم: /, isDone: "Good habit، تمّت" };
      // The dashboard hides the way in on a phone, so the size changes after it.
      await page.setViewportSize({ width: 1440, height: 1024 });
      await mockFamily(page, { ready: true });
      await openSpaceHome(page, locale, words.start);
      await page.setViewportSize(viewport);

      const tasks = page.getByRole("button", { name: words.tasks });
      await expect(tasks).toContainText("0 / 2");
      await expect(page.locator(".cw-home-meals")).toContainText("2 / 3");
      await tasks.click();
      const popup = page.getByRole("dialog");
      await expect(popup).toBeVisible();
      await page.waitForTimeout(400);
      await shot(page, `${size}-${locale}-1`);

      const panel = page.locator(".cw-home-popup-panel");
      const before = await panel.boundingBox();

      await popup.getByRole("button", { name: words.done }).click();
      await expect(popup.getByRole("img", { name: words.isDone })).toBeVisible();
      // Step 3: the pet cheers over the scrim, and the meal is not on the meter yet.
      const bubble = page.locator(".cw-home-popup .cw-home-bubble");
      await expect(bubble).toHaveText(locale === "en" ? "Great job!" : "عمل رائع!");
      await expect(page.locator(".cw-home-popup .cw-home-meals")).toContainText("2 / 3");
      // The pop-up stays where it was when the bar comes over the scrim.
      expect((await panel.boundingBox())?.y).toBeCloseTo(before?.y ?? 0, 0);
      await page.waitForTimeout(400);
      await shot(page, `${size}-${locale}-3`);

      // Step 4: the pop-up leaves, and the pet eats.
      await expect(popup).toBeHidden();
      await expect(page.locator(".cw-home-bubble")).toHaveText(
        locale === "en" ? "Yum! +1 meal" : "لذيذ! +1 وجبة",
      );
      await expect(page.locator(".cw-home-meals")).toContainText("3 / 3");
      await expect(tasks).toContainText("1 / 2");
      await page.waitForTimeout(500);
      await shot(page, `${size}-${locale}-4`);
      await expect(page.locator(".cw-home-bubble")).toBeHidden();
    });
  }
}

test("without the API's done, the task stays open and says it was not saved", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1024 });
  await mockFamily(page, { ready: false });
  await openSpaceHome(page, "en", "Start session");
  await expect(page.locator(".cw-home-meals")).toHaveCount(0);
  const tasks = page.getByRole("button", { name: /^Tasks/ });
  await expect(tasks).toHaveText("Tasks2");
  await tasks.click();
  const popup = page.getByRole("dialog");
  await popup.getByRole("button", { name: "Done: Good habit" }).click();
  await expect(popup.getByRole("alert")).toHaveText("We couldn't save that. Try again.");
  await expect(popup.getByRole("button", { name: "Done: Good habit" })).toBeVisible();
  await popup.getByRole("button", { name: "Close" }).click();
  await expect(popup).toBeHidden();
});
