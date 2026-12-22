import { test, expect, type Page } from "@playwright/test";

// Today's missions of a child (Figma "Child World · 6–8", section "6 · Mission flow"). The child has
// no Done: the parent confirms a task about daily life, and finishing its lesson completes a linked
// one. Back home after that: "Great job!" and the pet's meal. Synthetic data, mocked API answers.

const LAYLA = "c00000000000000000000001";
const TASK = "a00000000000000000000001";
const LESSON = "b00000000000000000000009";

const task = {
  status: "pending",
  assignedAt: new Date().toISOString(),
  completedAt: null,
  observation: null,
  childDoneAt: null as string | null,
  today: true,
};

function tasksAnswer(confirmed: boolean) {
  const at = new Date().toISOString();
  return {
    tasks: [
      {
        ...task,
        id: TASK,
        task: {
          title: "Good habit",
          arabicTitle: "عادة حسنة",
          text: { en: "Say hello to a neighbour", ar: "سلّم على جارك" },
        },
        link: null,
        ...(confirmed ? { status: "completed", completedAt: at, childDoneAt: at } : {}),
      },
      {
        ...task,
        id: "a00000000000000000000002",
        task: { title: "Learn Wudu", domain: "faith", text: { en: "Do the lesson.", ar: null } },
        link: { planet: "faith", contentId: LESSON, title: { en: "Wudu", ar: null } },
      },
    ],
    meals: { eaten: confirmed ? 3 : 2, total: 3 },
  };
}

/** `confirm()` makes the API answer as it does once the parent confirmed the task. */
async function mockFamily(page: Page) {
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
            done: false,
          },
        ],
      },
    },
    [`/api/v1/children/${LAYLA}/tasks`]: tasksAnswer(false),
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
  return {
    confirm: () => {
      answers[`/api/v1/children/${LAYLA}/tasks`] = tasksAnswer(true);
    },
  };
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
    test(`the parent's confirmation feeds the pet · ${size} · ${locale}`, async ({ page }) => {
      const words =
        locale === "en"
          ? {
              start: "Start session",
              tasks: /^Tasks/,
              ask: "Done? Ask your parent to confirm it.",
              says: "Say hello to a neighbour",
              isDone: "Good habit, done",
            }
          : {
              start: "ابدأ الجلسة",
              tasks: /^المهام/,
              ask: "أنجزتها؟ اطلب من أحد والديك تأكيدها.",
              says: "سلّم على جارك",
              isDone: "عادة حسنة، تمّت",
            };
      // The dashboard hides the way in on a phone, so the size changes after it.
      await page.setViewportSize({ width: 1440, height: 1024 });
      const family = await mockFamily(page);
      await openSpaceHome(page, locale, words.start);
      await page.setViewportSize(viewport);

      const tasks = page.getByRole("button", { name: words.tasks });
      await expect(tasks).toContainText("0 / 3");
      await expect(page.locator(".cw-home-meals:visible")).toContainText("2 / 3");
      await tasks.click();
      const popup = page.getByRole("dialog");
      await expect(popup).toBeVisible();
      await expect(popup.getByText(words.says)).toBeVisible();
      // The task on no planet is under Family tasks, apart from the planets' own
      const familyTasks = popup.getByRole("region", {
        name: locale === "en" ? "Family tasks" : "المهام العائلية",
      });
      await expect(familyTasks.getByRole("listitem")).toHaveCount(1);
      await expect(familyTasks).toContainText(words.says);
      // One line only: the linked task says nothing about the parent
      await expect(popup.getByText(words.ask)).toHaveCount(1);
      await expect(popup.getByRole("button", { name: /^(Done|تم)/ })).toHaveCount(0);
      await page.waitForTimeout(400);
      await shot(page, `${size}-${locale}-1`);

      // The parent confirms it; the child comes back to their home
      family.confirm();
      await page.reload();
      await expect(page.locator(".cw-home-bubble:visible")).toHaveText(
        locale === "en" ? "Great job!" : "عمل رائع!",
      );
      await expect(page.locator(".cw-home-meals:visible")).toContainText("2 / 3");
      await expect(page.locator(".cw-home-bubble:visible")).toHaveText(
        locale === "en" ? "Yum! +1 meal" : "لذيذ! +1 وجبة",
      );
      await expect(page.locator(".cw-home-meals:visible")).toContainText("3 / 3");
      await expect(tasks).toContainText("1 / 3");
      await expect(page.locator(".cw-home-bubble:visible")).toHaveCount(0);
      await tasks.click();
      await expect(popup.getByRole("img", { name: words.isDone })).toBeVisible();
      await shot(page, `${size}-${locale}-2`);

      // It cheers once
      await page.reload();
      await expect(page.locator(".cw-home-meals:visible")).toContainText("3 / 3");
      await page.waitForTimeout(1200);
      await expect(page.locator(".cw-home-bubble:visible")).toHaveCount(0);
    });
  }
}

test("a linked task's Start opens its own lesson", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1024 });
  await mockFamily(page);
  await openSpaceHome(page, "en", "Start session");
  await page.getByRole("button", { name: /^Tasks/ }).click();
  const asked = page.waitForRequest((request) => request.url().includes("/faith/lesson"));
  await page.getByRole("dialog").getByRole("button", { name: "Start: Learn Wudu" }).click();
  expect(new URL((await asked).url()).searchParams.get("open")).toBe(LESSON);
  await expect(page).toHaveURL(/\/en\/faith$/);
});

test("the pet has a meal for each of today's tasks, and none on a day without tasks", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1024 });
  await mockFamily(page);
  let answer: object = { tasks: [], meals: { eaten: 0, total: 0 } };
  await page.route(`**/api/v1/children/${LAYLA}/tasks`, (route) =>
    route.fulfill({ json: { status: "success", ...answer } }),
  );
  await openSpaceHome(page, "en", "Start session");
  await expect(page.locator(".cw-home-pet:visible")).toBeVisible();
  await expect(page.locator(".cw-home-meals:visible")).toHaveCount(0);

  for (const [eaten, total] of [
    [1, 5],
    [8, 8],
  ]) {
    answer = { ...tasksAnswer(false), meals: { eaten, total } };
    await page.reload();
    const meals = page.locator(".cw-home-meals:visible");
    await expect(meals).toContainText(`${eaten} / ${total}`);
    await expect(meals.locator(".cw-home-meals-meter > span")).toHaveCount(total);
    await expect(meals.locator("[data-eaten]")).toHaveCount(eaten);
    if (process.env.SHOTS)
      await meals.screenshot({ path: `${process.env.SHOTS}/meals-${total}.png` });
  }
});
