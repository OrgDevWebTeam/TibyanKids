import { test, expect, type Page } from "./test";

// The task after a planet's lesson (Figma "Child World · 6–8", section "17· Mission after a
// planet"), at the end of a Faith lesson of one question. Synthetic data: the API is mocked.

const LAYLA = "c00000000000000000000001";
const TITLE = { en: "Help at home", ar: "ساعد في البيت" };
const TEXT = {
  en: "With a grown-up, help tidy one room today.",
  ar: "مع أحد الكبار، ساعد في ترتيب غرفة واحدة اليوم.",
};

type Locale = "en" | "ar";
type Options = { task?: boolean; status?: number };

/** The family's API; returns the bodies sent to the after-planet route. */
async function mockFamily(page: Page, locale: Locale, { task = true, status = 200 }: Options = {}) {
  const asked: unknown[] = [];
  const child = {
    id: LAYLA,
    name: "Layla",
    gender: "female",
    dateOfBirth: "2019-05-01T00:00:00.000Z",
    ageBand: "6-8",
    status: "active",
    hasPin: true,
  };
  const lesson = {
    id: "test-lesson",
    title: { en: "Test lesson", ar: "درس تجريبي" },
    questions: [
      {
        code: "Q-ONE",
        prompt: { en: "Pick the first one", ar: "اختر الأول" },
        choices: [
          { id: "a", en: "First", ar: "الأول" },
          { id: "b", en: "Second", ar: "الثاني" },
        ],
      },
    ],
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
    [`/api/v1/children/${LAYLA}/faith/lesson`]: { lesson },
    [`/api/v1/children/${LAYLA}/faith/questions/Q-ONE/answer`]: {
      attempt: { correct: true },
      reward: { xp: 15 },
    },
  };
  await page.route("**/api/v1/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === `/api/v1/children/${LAYLA}/tasks/after-planet`) {
      asked.push(route.request().postDataJSON());
      if (status !== 200) return route.fulfill({ status, json: { message: "Synthetic failure" } });
      const given = {
        id: "a00000000000000000000001",
        status: "pending",
        assignedAt: "2026-12-17T08:00:00.000Z",
        completedAt: null,
        childDoneAt: null,
        task: { title: TITLE[locale], description: TEXT[locale], domain: "faith" },
        observation: null,
      };
      return route.fulfill({ json: { status: "success", task: task ? given : null } });
    }
    const answer = answers[pathname];
    if (answer) return route.fulfill({ json: { status: "success", ...answer } });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.addInitScript((child) => {
    const now = new Date();
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    localStorage.setItem("tibyan.home.v1", JSON.stringify({ planet: { [child]: "faith" } }));
    localStorage.setItem("tibyan.pets.v1", JSON.stringify({ [child]: "cat" }));
    localStorage.setItem("tibyan.planetGreetings.v1", JSON.stringify({ [`${child}:faith`]: day }));
  }, LAYLA);
  return asked;
}

/** From the parent's sign-in to the lesson's last answer. */
async function finishLesson(
  page: Page,
  locale: Locale,
  viewport?: { width: number; height: number },
) {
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
  await page
    .getByRole("button", { name: /Faith|الإيمان/ })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/faith$`), { timeout: 20000 });
  // The parent's pages keep the desktop's size; only the child's lesson is checked in each size
  if (viewport) await page.setViewportSize(viewport);
  await page.getByRole("radio", { name: /First|الأول/ }).click();
}

const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });

const shot = (page: Page, name: string) =>
  process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined;

for (const [size, viewport] of Object.entries({
  desktop: { width: 1440, height: 1024 },
  tablet: { width: 1024, height: 768 },
  phone: { width: 844, height: 390 },
})) {
  for (const locale of ["en", "ar"] as const) {
    test(`shows the planet's task, then the celebration · ${size} · ${locale}`, async ({
      page,
    }) => {
      const words =
        locale === "en"
          ? { kind: "Faith task", go: "Continue", pet: "Let’s do it!", done: "Lesson complete!" }
          : { kind: "مهمة الإيمان", go: "متابعة", pet: "هيا بنا!", done: "أنهيتَ الدرس!" };
      const asked = await mockFamily(page, locale);
      await finishLesson(page, locale, viewport);

      await expect(heading(page, TITLE[locale])).toBeFocused({ timeout: 15000 });
      await expect(page.getByText(words.kind)).toBeVisible();
      await expect(page.getByText(TEXT[locale])).toBeVisible();
      // React asks twice in development; the API answers with the same task
      expect(asked[0]).toEqual({ domain: "faith", lessonId: "test-lesson" });

      // Continue comes in with the pet, after 3.6 seconds
      const go = page.getByRole("button", { name: words.go, exact: true });
      await expect(go).toBeHidden();
      await expect(go).toBeVisible({ timeout: 6000 });
      await expect(page.getByText(words.pet)).toBeVisible();
      await page.waitForTimeout(1200);
      await shot(page, `task-${size}-${locale}`);
      expect(
        await page.evaluate(() => {
          const { scrollWidth, scrollHeight, clientWidth, clientHeight } = document.documentElement;
          return scrollWidth <= clientWidth && scrollHeight <= clientHeight;
        }),
      ).toBe(true);

      await go.click();
      await expect(page.locator(".mp-celebration.is-faith")).toBeVisible();
      await expect(heading(page, TITLE[locale])).toHaveCount(0);
    });
  }
}

for (const [width, height] of [
  [1280, 710],
  [1440, 1024],
  [768, 1024],
  [390, 844],
  [844, 390],
] as const) {
  test(`the celebration is in the middle of the screen · ${width}x${height}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mockFamily(page, "en", { task: false });
    await finishLesson(page, "en", { width, height });
    await expect(page.locator(".mp-celebration.is-faith")).toBeVisible({ timeout: 15000 });
    const box = (await page.locator(".mp-cel-group").boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.y + box.height / 2 - height / 2)).toBeLessThanOrEqual(1);
  });
}

test("on a small phone the pet does not cover the celebration's buttons", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockFamily(page, "en", { task: false });
  await finishLesson(page, "en", { width: 320, height: 568 });
  await expect(page.locator(".mp-celebration.is-faith")).toBeVisible({ timeout: 15000 });
  const buttons = (await page.locator(".mp-cel-actions").boundingBox())!;
  const bubble = (await page.locator(".mp-cel-bubble").boundingBox())!;
  expect(bubble.y).toBeGreaterThanOrEqual(buttons.y + buttons.height);
});

test("opens the celebration by itself after a minute", async ({ page }) => {
  await page.clock.install();
  await mockFamily(page, "en");
  await finishLesson(page, "en");
  await expect(heading(page, TITLE.en)).toBeVisible({ timeout: 15000 });
  await page.clock.fastForward(50_000);
  await expect(heading(page, TITLE.en)).toBeVisible();
  await expect(page.locator(".mp-celebration.is-faith")).toHaveCount(0);
  await page.clock.fastForward(10_000);
  await expect(page.locator(".mp-celebration.is-faith")).toBeVisible();
});

test("goes straight to the celebration with no task, and when the API fails", async ({ page }) => {
  await mockFamily(page, "en", { task: false });
  await finishLesson(page, "en");
  await expect(page.locator(".mp-celebration.is-faith")).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("Faith task")).toHaveCount(0);

  await page.unrouteAll();
  await mockFamily(page, "en", { status: 500 });
  await page.evaluate(() => localStorage.clear());
  await finishLesson(page, "en");
  await expect(page.locator(".mp-celebration.is-faith")).toBeVisible({ timeout: 15000 });
});

test("with reduced motion, everything is there from the start", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockFamily(page, "en");
  await finishLesson(page, "en");
  await expect(heading(page, TITLE.en)).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeVisible({
    timeout: 1000,
  });
  await expect(page.getByText("Let’s do it!")).toBeVisible({ timeout: 1000 });
});
