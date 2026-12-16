import { test, expect, type Page } from "@playwright/test";

// The Arabic planet (Figma "Child World · 6–8", section 7) with synthetic data: the API answers are
// mocked. The letter's questions and sounds are not in the API yet, so one mock has them, as the
// design draws them, and one has only what the API sends today. Other calls get a 404.

const LAYLA = "c00000000000000000000001";
const both = (text: string) => ({ ar: text, en: text });

const QUESTIONS = [
  {
    code: "Q-HEAR-BA",
    prompt: { en: "Listen… which letter do you hear?", ar: "استمع… أي حرف تسمع؟" },
    audioUrl: "/api/v1/sounds/ba",
    choices: [
      { id: "a", ...both("حرف الباء ب") },
      { id: "b", ...both("حرف التاء ت") },
      { id: "c", ...both("حرف الثاء ث") },
    ],
  },
  {
    code: "Q-DOT-BA",
    prompt: { en: "Where does the dot go?", ar: "أين تذهب النقطة؟" },
    choices: [
      { id: "a", ...both("ب النقطة تحت") },
      { id: "b", ...both("ن النقطة فوق") },
    ],
  },
];
const MEANING = {
  code: "M-KITAB",
  word: "كِتَابٌ",
  choices: [
    { id: "b", en: "Cup", ar: "للشرب" },
    { id: "a", en: "Book", ar: "للقراءة" },
    { id: "c", en: "Ball", ar: "للّعب" },
  ],
};

type Saved = { path: string; body: { clientAttemptId: string; choice?: string } };

/** The family's API. "a" is always the right answer, and every new right step gives 5 XP. */
async function mockFamily(page: Page, { questions = true, failOnce = "" } = {}) {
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
  const letter = { code: "L-BA", letter: "ب", name: { ar: "باء", en: "Ba" } };
  const stage = { items: 1, done: 0, tries: 0 };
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
    [`/api/v1/children/${LAYLA}/arabic/progress`]: {
      progress: { letters: stage, words: stage, meanings: stage },
    },
    letters: { items: [questions ? { ...letter, questions: QUESTIONS } : letter] },
    meanings: { items: [MEANING] },
  };
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.split("/arabic/")[1];
    if (path && route.request().method() === "POST") {
      if (path === failing) {
        failing = "";
        saved.push({ path: `failed ${path}`, body: route.request().postDataJSON() });
        return route.fulfill({ status: 500, json: { message: "Synthetic failure" } });
      }
      const body = route.request().postDataJSON() as Saved["body"];
      saved.push({ path, body });
      const correct = body.choice === undefined || body.choice === "a";
      return route.fulfill({
        json: { status: "success", attempt: { correct }, reward: { xp: correct ? 5 : 0 } },
      });
    }
    const answer = answers[url.searchParams.get("stage") ?? url.pathname];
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
      localStorage.setItem("tibyan.pets.v1", JSON.stringify({ [child]: "cat" }));
      const now = new Date();
      const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      if (greetedToday) {
        localStorage.setItem(
          "tibyan.planetGreetings.v1",
          JSON.stringify({ [`${child}:arabic`]: day }),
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

/** From the Space home, through the planet the rocket is parked by: Arabic at first. */
async function openPlanet(page: Page, locale: "en" | "ar") {
  await page
    .getByRole("button", { name: /Arabic|العربية/ })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/arabic$`), { timeout: 20000 });
}

/** Passes the mouse over the whole panel in close rows, so over the whole letter. */
async function traceLetter(page: Page) {
  const box = await page.locator(".ap-trace-panel").boundingBox();
  if (!box) throw new Error("No tracing panel");
  await page.mouse.move(box.x + 10, box.y + 10);
  await page.mouse.down();
  for (let row = 0; row <= 10; row += 1) {
    const y = box.y + 10 + (row / 10) * (box.height - 20);
    await page.mouse.move(row % 2 ? box.x + box.width - 10 : box.x + 10, y);
    await page.mouse.move(row % 2 ? box.x + 10 : box.x + box.width - 10, y, { steps: 4 });
  }
  await page.mouse.up();
}

test.describe("Arabic planet", () => {
  test("greets, then goes through the four steps to the celebration", async ({ page }) => {
    const saved = await mockFamily(page);
    await prepareDevice(page, false);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");

    await expect(page.getByText("Arabic planet · Letter ب")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Hi Layla!" })).toBeVisible();
    await expect(page.getByText("Let’s start learning on the Arabic planet!")).toBeVisible();

    // A wrong answer locks nothing: the pet encourages, and another tap answers.
    await expect(page.getByRole("heading", { level: 1, name: /which letter/ })).toBeFocused({
      timeout: 8000,
    });
    await expect(page.locator(".ap-audio")).toBeVisible();
    await page.getByRole("radio", { name: "حرف التاء ت" }).click();
    await expect(page.getByText("Try again, Layla!")).toBeVisible();
    await expect(
      page.getByRole("status").filter({ hasText: "Not quite, try again" }),
    ).toBeAttached();
    await page.getByRole("radio", { name: "حرف الباء ب" }).click();
    await expect(page.getByText("Well done, Layla!")).toBeVisible();

    // The second question has no sound, so no sound button.
    await expect(page.getByRole("heading", { level: 1, name: /dot go/ })).toBeFocused();
    await expect(page.locator(".ap-audio")).toHaveCount(0);
    await page.getByRole("radio", { name: "ب النقطة تحت" }).click();
    await expect(page.getByText("Excellent! You’re amazing, Layla!")).toBeVisible();

    await expect(
      page.getByRole("heading", { level: 1, name: "Trace the letter ب with your finger" }),
    ).toBeFocused();
    await expect(page.getByText("You can do it!")).toBeVisible();
    await expect(page.locator(".ap-finger")).toBeVisible();
    expect(saved).toHaveLength(3);
    await traceLetter(page);

    await expect(page.getByText("Arabic planet · Word meaning")).toBeVisible();
    await page.getByRole("radio", { name: "Book" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "Lesson complete!" })).toBeVisible();
    // The design's reveal: the light trails first, then the XP counts up and the buttons show.
    await expect(page.locator(".cw-reveal-trail")).toHaveCount(8);
    await expect(page.getByRole("button", { name: "Go to the next planet" })).toBeHidden();
    await expect(page.getByText("+20", { exact: true })).toBeVisible({ timeout: 10000 });
    expect(saved.map(({ path }) => path)).toEqual([
      "questions/Q-HEAR-BA/answer",
      "questions/Q-HEAR-BA/answer",
      "questions/Q-DOT-BA/answer",
      "letters/L-BA/complete",
      "meanings/M-KITAB/answer",
    ]);
    expect(new Set(saved.map(({ body }) => body.clientAttemptId)).size).toBe(5);

    await page.getByRole("button", { name: "Go to the next planet" }).click();
    await expect(page).toHaveURL(/\/en\/today$/);
    const home = await page.evaluate(() => localStorage.getItem("tibyan.home.v1"));
    expect(JSON.parse(home ?? "{}").planet).toEqual({ [LAYLA]: "quran" });
  });

  test("shows what the API has today, and resumes where the child stopped", async ({ page }) => {
    const saved = await mockFamily(page, { questions: false, failOnce: "letters/L-BA/complete" });
    await prepareDevice(page, true);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");

    // The tracing comes first, without a pointer too. A failed save is sent again as the same step.
    await expect(page.locator(".mp-progress-step")).toHaveCount(2);
    await page.locator(".ap-trace-keys").focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("Arabic planet · Word meaning")).toBeVisible();
    expect(saved).toHaveLength(2);
    expect(saved[1]?.body.clientAttemptId).toBe(saved[0]?.body.clientAttemptId);

    await page.getByRole("button", { name: "Home" }).click();
    const leave = page.getByRole("dialog", { name: "Do you want to leave the Arabic planet?" });
    await leave.getByRole("button", { name: "Go home" }).click();
    await expect(page).toHaveURL(/\/en\/today$/);
    await openPlanet(page, "en");
    await expect(page.getByText("You stopped at step 2. Shall we carry on?")).toBeVisible();
    await page.getByRole("button", { name: "Start over" }).click();
    await expect(page.locator(".ap-trace-panel")).toBeVisible();
  });

  test("speaks to a girl in Arabic, mirrored, and moves between answers with the arrows", async ({
    page,
  }) => {
    await mockFamily(page);
    await prepareDevice(page, true);
    await openSpaceHome(page, "ar");
    await openPlanet(page, "ar");

    await expect(page.getByText("كوكب العربية · حرف ب")).toBeVisible();
    const tiles = page.getByRole("radio");
    await tiles.first().focus();
    await page.keyboard.press("ArrowLeft");
    await expect(tiles.nth(1)).toBeFocused();
    const [first, second] = [await tiles.first().boundingBox(), await tiles.nth(1).boundingBox()];
    expect(first && second && first.x > second.x).toBe(true);

    await page.getByRole("radio", { name: "حرف التاء ت" }).click();
    await expect(page.getByText("جرّبي مرة أخرى يا Layla!")).toBeVisible();
    await page.getByRole("button", { name: "البيت" }).click();
    const leave = page.getByRole("dialog", { name: "هل تريدين مغادرة كوكب العربية؟" });
    await leave.getByRole("button", { name: "ابقَي هنا" }).click();
    await expect(leave).toBeHidden();
  });
});
