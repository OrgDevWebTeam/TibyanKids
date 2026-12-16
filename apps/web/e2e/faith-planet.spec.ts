import { test, expect, type Page } from "@playwright/test";

// The Faith planet (Figma "Child World · 6–8", section 8) with synthetic data: the API answers are
// mocked, in the names the web is ready for. The API has no Faith lessons yet, which is a 404.

const LAYLA = "c00000000000000000000001";

const LESSON = {
  id: "wudu",
  title: { en: "Wudu’", ar: "الوضوء" },
  questions: [
    {
      code: "Q-FIRST",
      prompt: { en: "In wudu’, what do we wash first?", ar: "في الوضوء، ماذا نغسل أولًا؟" },
      audioUrl: "/api/v1/sounds/wudu-first",
      choices: [
        { id: "a", en: "Our hands", ar: "اليدين" },
        { id: "b", en: "Our feet", ar: "القدمين" },
        { id: "c", en: "Our face", ar: "الوجه" },
      ],
    },
    {
      code: "Q-NEXT",
      prompt: {
        en: "After washing our hands, what comes next?",
        ar: "بعد غسل اليدين، ماذا نفعل؟",
      },
      choices: [
        { id: "a", en: "Rinse our mouth", ar: "نتمضمض" },
        { id: "b", en: "Wash our feet", ar: "نغسل القدمين" },
      ],
    },
  ],
};

type Saved = { code: string; body: { clientAttemptId: string; choice: string } };

/** The family's API. "a" is always the right answer, and it gives 15 XP. */
async function mockFamily(page: Page, { lesson = true, failOnce = false } = {}) {
  const saved: Saved[] = [];
  let failing = failOnce;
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
    ...(lesson ? { [`/api/v1/children/${LAYLA}/faith/lesson`]: { lesson: LESSON } } : {}),
  };
  await page.route("**/api/v1/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const code = /\/faith\/questions\/([^/]+)\/answer$/.exec(pathname)?.[1];
    if (code) {
      const body = route.request().postDataJSON() as Saved["body"];
      saved.push({ code, body });
      if (failing) {
        failing = false;
        return route.fulfill({ status: 500, json: { message: "Synthetic failure" } });
      }
      const correct = body.choice === "a";
      return route.fulfill({
        json: { status: "success", attempt: { correct }, reward: { xp: correct ? 15 : 0 } },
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
      localStorage.setItem("tibyan.home.v1", JSON.stringify({ planet: { [child]: "faith" } }));
      localStorage.setItem("tibyan.pets.v1", JSON.stringify({ [child]: "cat" }));
      const now = new Date();
      const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      if (greetedToday) {
        localStorage.setItem(
          "tibyan.planetGreetings.v1",
          JSON.stringify({ [`${child}:faith`]: day }),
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

/** From the Space home, through the planet the rocket is parked by: Faith on this device. */
async function openPlanet(page: Page, locale: "en" | "ar") {
  await page
    .getByRole("button", { name: /Faith|الإيمان/ })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/faith$`), { timeout: 20000 });
}

test.describe("Faith planet", () => {
  test("greets, asks the lesson's questions, then celebrates in pink", async ({ page }) => {
    const saved = await mockFamily(page);
    await prepareDevice(page, false);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");

    await expect(page.getByText("Faith planet · Wudu’")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Hi Layla!" })).toBeVisible();
    await expect(page.getByText("Let’s start learning on the Faith planet!")).toBeVisible();

    await expect(page.getByRole("heading", { level: 1, name: /wash first/ })).toBeFocused({
      timeout: 8000,
    });
    await expect(page.locator(".ap-audio")).toHaveCSS("background-color", "rgb(255, 138, 216)");
    await page.getByRole("radio", { name: "Our feet" }).click();
    await expect(page.getByText("Try again, Layla!")).toBeVisible();
    await page.getByRole("radio", { name: "Our hands" }).click();
    await expect(page.getByText("Well done, Layla!")).toBeVisible();

    // The second question has no sound, so no sound button.
    await expect(page.getByRole("heading", { level: 1, name: /comes next/ })).toBeFocused();
    await expect(page.locator(".ap-audio")).toHaveCount(0);
    await page.getByRole("radio", { name: "Rinse our mouth" }).click();
    await expect(page.getByText("Excellent! You’re amazing, Layla!")).toBeVisible();

    await expect(page.getByRole("heading", { level: 1, name: "Lesson complete!" })).toBeVisible();
    await expect(page.locator(".mp-celebration.is-faith .cw-reveal-trail")).toHaveCount(8);
    await expect(page.getByText("+30", { exact: true })).toBeVisible({ timeout: 10000 });
    expect(saved.map(({ code, body }) => [code, body.choice])).toEqual([
      ["Q-FIRST", "b"],
      ["Q-FIRST", "a"],
      ["Q-NEXT", "a"],
    ]);

    await page.getByRole("button", { name: "Go to the next planet" }).click();
    await expect(page).toHaveURL(/\/en\/today$/);
    const home = await page.evaluate(() => localStorage.getItem("tibyan.home.v1"));
    expect(JSON.parse(home ?? "{}").planet).toEqual({ [LAYLA]: "story" });
  });

  test("sends a failed answer again as the same one, and resumes the lesson", async ({ page }) => {
    const saved = await mockFamily(page, { failOnce: true });
    await prepareDevice(page, true);
    await openSpaceHome(page, "ar");
    await openPlanet(page, "ar");

    await expect(page.getByText("كوكب الإيمان · الوضوء")).toBeVisible();
    await page.getByRole("radio", { name: "اليدين" }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await page.getByRole("radio", { name: "اليدين" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /ماذا نفعل/ })).toBeFocused();
    expect(saved).toHaveLength(2);
    expect(saved[1]?.body.clientAttemptId).toBe(saved[0]?.body.clientAttemptId);

    await page.getByRole("button", { name: "البيت" }).click();
    const leave = page.getByRole("dialog", { name: "هل تريدين مغادرة كوكب الإيمان؟" });
    await leave.getByRole("button", { name: "غادري إلى البيت" }).click();
    await openPlanet(page, "ar");
    await expect(page.locator(".mp-progress-step.is-done")).toHaveCount(1);
    await expect(page.getByRole("radio")).toHaveCount(0);
  });

  test("says there are no lessons yet, with a way back", async ({ page }) => {
    await mockFamily(page, { lesson: false });
    await prepareDevice(page, true);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");

    await expect(page.getByText("No lessons here yet")).toBeVisible();
    await page.getByRole("link", { name: "Back to space" }).click();
    await expect(page).toHaveURL(/\/en\/today$/);
  });
});
