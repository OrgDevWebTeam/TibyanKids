import { test, expect, type Page } from "@playwright/test";

// The Manners (Character) planet (Figma "Child World · 6–8", section 13) with synthetic data: the
// API answers are mocked, in the shape of GET /children/:id/character/lesson.

const LAYLA = "c00000000000000000000001";

const LESSON = {
  id: "kindness",
  title: { en: "Helping a friend", ar: "مساعدة صديق" },
  value: { en: "Kindness", ar: "اللطف" },
  questions: [
    {
      code: "Q-CRAYONS",
      prompt: {
        en: "Your friend dropped her crayons. What do you do?",
        ar: "أسقطت صديقتك ألوانها. ماذا تفعل؟",
      },
      audioUrl: "/api/v1/sounds/crayons",
      choices: [
        { id: "a", en: "Help her", ar: "أساعدها" },
        { id: "b", en: "Walk away", ar: "أمشي" },
        { id: "c", en: "Laugh", ar: "أضحك" },
      ],
    },
    {
      code: "Q-SHARE",
      prompt: {
        en: "Your brother has no snack. What do you do?",
        ar: "ليس مع أخيك طعام. ماذا تفعل؟",
      },
      choices: [
        { id: "a", en: "Share mine", ar: "أشاركه طعامي" },
        { id: "b", en: "Eat it all", ar: "آكله كله" },
      ],
    },
  ],
};

type Saved = { code: string; body: { clientAttemptId: string; choice: string } };

/** The family's API. "a" is always the right answer, and it gives 5 XP. */
async function mockFamily(page: Page, { lesson = true } = {}) {
  const saved: Saved[] = [];
  const child = {
    id: LAYLA,
    name: "Layla",
    gender: "female",
    dateOfBirth: "2019-05-01T00:00:00.000Z",
    ageBand: "6-8",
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
    [`/api/v1/consents/${LAYLA}`]: {
      consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }],
    },
    [`/api/v1/children/${LAYLA}/pin/verify`]: { ok: true },
    [`/api/v1/children/${LAYLA}/placement`]: { tracks: [] },
    "/api/v1/quran/ayat": { ayat: [] },
    [`/api/v1/children/${LAYLA}/today`]: {
      plan: { date: "2026-12-16", timeZone: "Asia/Amman", items: [] },
    },
    [`/api/v1/children/${LAYLA}/character/lesson`]: { lesson: lesson ? LESSON : null },
  };
  await page.route("**/api/v1/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const code = /\/character\/questions\/([^/]+)\/answer$/.exec(pathname)?.[1];
    if (code) {
      const body = route.request().postDataJSON() as Saved["body"];
      saved.push({ code, body });
      const correct = body.choice === "a";
      return route.fulfill({
        json: { status: "success", attempt: { correct }, reward: { xp: correct ? 5 : 0 } },
      });
    }
    const answer = answers[pathname];
    if (answer) return route.fulfill({ json: { status: "success", ...answer } });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return saved;
}

/** Layla's pet is the cat on this device; `greeted` says the planet greeted her today. */
async function prepareDevice(page: Page, greeted: boolean) {
  await page.addInitScript(
    ([child, greetedToday]) => {
      if (sessionStorage.getItem("e2e-prepared")) return;
      sessionStorage.setItem("e2e-prepared", "1");
      localStorage.setItem("tibyan.home.v1", JSON.stringify({ planet: { [child]: "manners" } }));
      localStorage.setItem("tibyan.pets.v1", JSON.stringify({ [child]: "cat" }));
      const now = new Date();
      const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      if (greetedToday) {
        localStorage.setItem(
          "tibyan.planetGreetings.v1",
          JSON.stringify({ [`${child}:manners`]: day }),
        );
      }
    },
    [LAYLA, greeted] as const,
  );
}

async function openSpaceHome(page: Page, locale: "en" | "ar") {
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: /Start session|ابدأ الجلسة/ }).click();
  await page
    .getByRole("link", { name: /Enter child interface|الدخول لواجهة الطفل/ })
    .first()
    .click();
  for (const key of ["1", "2", "3", "4"]) {
    await page.getByRole("button", { name: key, exact: true }).click();
  }
  await expect(page).toHaveURL(new RegExp(`/${locale}/today$`), { timeout: 20000 });
}

/** From the Space home, through the planet the rocket is parked by: Manners on this device. */
async function openPlanet(page: Page, locale: "en" | "ar") {
  await page
    .getByRole("button", { name: /Character|الأخلاق/ })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/manners$`), { timeout: 20000 });
}

test.describe("Manners planet", () => {
  test("greets, asks the lesson's questions, then celebrates in coral", async ({ page }) => {
    const saved = await mockFamily(page);
    await prepareDevice(page, false);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");

    // The plate names the value the lesson teaches.
    await expect(page.getByText("Character planet · Kindness")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Hi Layla!" })).toBeVisible();
    await expect(page.getByText("Let’s start learning on the Character planet!")).toBeVisible();

    await expect(page.getByRole("heading", { level: 1, name: /crayons/ })).toBeFocused({
      timeout: 8000,
    });
    await expect(page.locator(".ap-audio")).toHaveCSS("background-color", "rgb(255, 122, 89)");
    await page.getByRole("radio", { name: "Walk away" }).click();
    await expect(page.getByText("Try again, Layla!")).toBeVisible();
    await page.getByRole("radio", { name: "Help her" }).click();
    await expect(page.getByText("Well done, Layla!")).toBeVisible();

    await expect(page.getByRole("heading", { level: 1, name: /snack/ })).toBeFocused();
    await expect(page.locator(".ap-audio")).toHaveCount(0);
    await page.getByRole("radio", { name: "Share mine" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "Lesson complete!" })).toBeVisible();
    await expect(page.locator(".mp-celebration.is-manners .cw-reveal-trail")).toHaveCount(8);
    await expect(page.getByText("+10", { exact: true })).toBeVisible({ timeout: 10000 });
    expect(saved.map(({ code, body }) => [code, body.choice])).toEqual([
      ["Q-CRAYONS", "b"],
      ["Q-CRAYONS", "a"],
      ["Q-SHARE", "a"],
    ]);

    await page.getByRole("button", { name: "Go to the next planet" }).click();
    await expect(page).toHaveURL(/\/en\/today$/);
    const home = await page.evaluate(() => localStorage.getItem("tibyan.home.v1"));
    expect(JSON.parse(home ?? "{}").planet).toEqual({ [LAYLA]: "faith" });
  });

  test("asks before leaving, and welcomes the child back where she stopped", async ({ page }) => {
    await mockFamily(page);
    await prepareDevice(page, true);
    await openSpaceHome(page, "ar");
    await openPlanet(page, "ar");

    await expect(page.getByText("كوكب الأخلاق · اللطف")).toBeVisible();
    await page.getByRole("radio", { name: "أساعدها" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /أخيك/ })).toBeFocused();

    await page.getByRole("button", { name: "البيت" }).click();
    const leave = page.getByRole("dialog", { name: "هل تريدين مغادرة كوكب الأخلاق؟" });
    await leave.getByRole("button", { name: "غادري إلى البيت" }).click();
    await openPlanet(page, "ar");
    await expect(page.locator(".mp-resume")).toBeVisible();
    await expect(page.locator(".mp-progress-step.is-done")).toHaveCount(1);
    await page.getByRole("button", { name: "تابع" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /أخيك/ })).toBeFocused();
  });

  test("keeps the cockpit's window empty while there is no lesson", async ({ page }) => {
    await mockFamily(page, { lesson: false });
    await prepareDevice(page, true);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");

    await expect(
      page.getByRole("heading", { level: 1, name: "No lessons here yet" }),
    ).toBeAttached();
    await expect(page.getByRole("button", { name: "Next" })).toHaveCount(0);
    await page.getByRole("button", { name: "Home" }).click();
    await page
      .getByRole("dialog", { name: "Do you want to leave the Character planet?" })
      .getByRole("button", { name: /Go home/ })
      .click();
    await expect(page).toHaveURL(/\/en\/today$/);
  });
});
