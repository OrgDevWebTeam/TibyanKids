import { test, expect, type Page } from "@playwright/test";

// The Manners planet (Figma "Child World · 6–8", section 13) with synthetic data: the API answers
// are mocked, so the child's way in (profile, PIN, Space home, missions) and a manners story's
// journey can be shown without a real child. Calls the test does not answer get a 404.

const PARENT = {
  token: "e2e-parent-token",
  user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
  family: { id: "f00000000000000000000001" },
};

const LAYLA = "c00000000000000000000001";
const KINDNESS = "s00000000000000000000001";
const COLOURS = "s00000000000000000000002";

const PROMPT = "Your friend dropped her crayons. What do you do?";
const ANSWERS = ["Help her", "Walk away", "Laugh"];
const MISSION = "Help someone at home today";

type Story = { id: string; title: string; domain: string };
const STORIES: Story[] = [
  { id: KINDNESS, title: "Kindness", domain: "character" },
  { id: COLOURS, title: "Colours of the sky", domain: "future_skills" },
];

/**
 * The family's API: Layla (with a PIN and consent), her day with the stories, and each story's package. It
 * counts the finished stories.
 */
async function mockFamily(page: Page) {
  const completed: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === "/api/v1/auth/login")
      return route.fulfill({ json: { status: "success", ...PARENT } });
    if (path === "/api/v1/children") {
      return route.fulfill({
        json: {
          status: "success",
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
      });
    }
    if (path === `/api/v1/consents/${LAYLA}`) {
      return route.fulfill({
        json: {
          status: "success",
          consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }],
        },
      });
    }
    if (path === `/api/v1/children/${LAYLA}/pin/verify`)
      return route.fulfill({ json: { status: "success", ok: true } });
    if (path === `/api/v1/children/${LAYLA}/placement`)
      return route.fulfill({ json: { status: "success", tracks: [] } });
    if (path === "/api/v1/quran/ayat")
      return route.fulfill({ json: { status: "success", ayat: [] } });
    if (path === `/api/v1/children/${LAYLA}/today`) {
      return route.fulfill({
        json: {
          status: "success",
          plan: {
            date: "2026-12-10",
            timeZone: "Asia/Amman",
            items: STORIES.map((story) => ({
              kind: "content",
              reasonRule: "resume_lesson",
              contentId: story.id,
              title: story.title,
              type: "story",
              domain: story.domain,
              estimatedMinutes: 10,
            })),
          },
        },
      });
    }
    const story = STORIES.find((item) => path === `/api/v1/stories/${item.id}/task`);
    if (story) {
      return route.fulfill({
        json: {
          status: "success",
          story: { id: story.id, title: story.title },
          task: { title: MISSION, description: "", estimatedMinutes: 10, domain: story.domain },
          challenge: { prompt: PROMPT, options: ANSWERS.map((text) => ({ text })) },
        },
      });
    }
    const done = STORIES.find(
      (item) => path === `/api/v1/children/${LAYLA}/stories/${item.id}/complete`,
    );
    if (done) {
      completed.push(done.id);
      return route.fulfill({
        json: {
          status: "success",
          task: {
            assignmentId: "a00000000000000000000001",
            task: { title: MISSION, domain: done.domain },
          },
          reward: { xp: 15 },
        },
      });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return completed;
}

/**
 * Layla's pet is the cat on this device; `greeted` says the planet already greeted her today, so
 * it opens on the step.
 */
async function prepareDevice(page: Page, greeted: boolean) {
  await page.addInitScript(
    ([child, greetedToday]) => {
      if (sessionStorage.getItem("e2e-prepared")) return;
      sessionStorage.setItem("e2e-prepared", "1");
      localStorage.setItem("tibyan.pets.v1", JSON.stringify({ [child]: "cat" }));
      const now = new Date();
      const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      if (greetedToday) {
        localStorage.setItem("tibyan.planetGreetings.v1", JSON.stringify({ [child]: day }));
      }
    },
    [LAYLA, greeted] as const,
  );
}

const TEXT = {
  en: { start: "Start session", missions: "Tasks", startStory: "Start" },
  ar: { start: "ابدأ الجلسة", missions: "المهام", startStory: "ابدأ" },
} as const;

/** Signs the synthetic parent in and opens Layla's world with her PIN. */
async function openSpaceHome(page: Page, locale: "en" | "ar") {
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: TEXT[locale].start }).click();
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

/** Opens a story from today's missions. */
async function openStory(page: Page, locale: "en" | "ar", title: string) {
  await page.getByRole("button", { name: new RegExp(TEXT[locale].missions) }).click();
  await page.getByRole("button", { name: `${TEXT[locale].startStory}: ${title}` }).click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/lesson$`), { timeout: 20000 });
}

test.describe("Manners planet", () => {
  test("greets on the first visit of the day, then goes through the journey to the celebration", async ({
    page,
  }) => {
    const completed = await mockFamily(page);
    await prepareDevice(page, false);
    await openSpaceHome(page, "en");
    await openStory(page, "en", "Kindness");

    await expect(page.getByText("Character planet · Kindness")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Hi Layla!" })).toBeVisible();
    await expect(page.getByText("Let’s start learning on the Character planet!")).toBeVisible();
    await expect(page.getByText("Story, coming up")).toBeAttached();
    // The pet says hi in the middle of the screen.
    const pet = await page.locator(".mp-cockpit > .mp-pet").boundingBox();
    const view = page.viewportSize();
    expect(pet && view && Math.abs(pet.x + pet.width / 2 - view.width / 2)).toBeLessThan(2);

    // The pet docks and the first step opens: the story has no content yet.
    const next = page.getByRole("button", { name: "Next" });
    await expect(next).toBeVisible({ timeout: 8000 });
    await expect(page.getByRole("heading", { level: 1, name: "Hi Layla!" })).toHaveCount(0);
    await expect(page.getByText("Story, current step")).toBeAttached();
    await next.click();

    // The decision: a tap answers, and the journey moves on.
    await expect(page.getByRole("heading", { level: 1, name: PROMPT })).toBeFocused();
    await expect(page.getByText("Story, done")).toBeAttached();
    for (const answer of ANSWERS) {
      await expect(page.getByRole("button", { name: answer })).toBeVisible();
    }
    await page.getByRole("button", { name: "Help her" }).click();
    await expect(page.getByRole("button", { name: "Help her" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByText("Activity, current step")).toBeAttached();

    // The activity records the story, which opens the real-life mission.
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByRole("heading", { level: 1, name: MISSION })).toBeVisible();
    expect(completed).toEqual([KINDNESS]);
    await page.getByRole("button", { name: "I did it!" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "Lesson complete!" })).toBeVisible();
    // The design's reveal: the light trails first, then the XP counts up and the buttons show.
    await expect(page.locator(".cw-reveal-trail")).toHaveCount(8);
    await expect(page.getByRole("button", { name: "Go to the next planet" })).toBeHidden();
    await expect(page.getByText("+15", { exact: true })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("Excellent!")).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to space" })).toBeVisible();
    await page.getByRole("button", { name: "Go to the next planet" }).click();
    await expect(page).toHaveURL(/\/en\/today$/);
    const home = await page.evaluate(() => localStorage.getItem("tibyan.home.v1"));
    expect(JSON.parse(home ?? "{}").planet).toEqual({ [LAYLA]: "faith" });
  });

  test("asks before leaving, and welcomes the child back where she stopped", async ({ page }) => {
    await mockFamily(page);
    await prepareDevice(page, true);
    await openSpaceHome(page, "en");
    await openStory(page, "en", "Kindness");

    // Greeted already today: the planet opens on the step.
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByRole("heading", { level: 1, name: PROMPT })).toBeVisible();

    await page.getByRole("button", { name: "Home" }).click();
    const leave = page.getByRole("dialog", { name: "Do you want to leave the Character planet?" });
    await expect(leave).toBeVisible();
    await expect(
      leave.getByText("Don’t worry, Layla, I saved your progress. Come back any time!"),
    ).toBeVisible();
    await leave.getByRole("button", { name: "Stay here" }).click();
    await expect(leave).toBeHidden();

    await page.getByRole("button", { name: "Home" }).click();
    await leave.getByRole("button", { name: "Go home" }).click();
    await expect(page).toHaveURL(/\/en\/today$/);

    await openStory(page, "en", "Kindness");
    await expect(
      page.getByRole("heading", { level: 1, name: "Welcome back, Layla!" }),
    ).toBeVisible();
    await expect(page.getByText("You stopped at step 2. Shall we carry on?")).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { level: 1, name: PROMPT })).toBeFocused();

    // Leaving again and starting over goes back to the story.
    await page.getByRole("button", { name: "Home" }).click();
    await leave.getByRole("button", { name: "Go home" }).click();
    await openStory(page, "en", "Kindness");
    await page.getByRole("button", { name: "Start over" }).click();
    await expect(page.getByText("Story, current step")).toBeAttached();
    await expect(page.getByRole("button", { name: "Next" })).toBeVisible();
  });

  test("is mirrored in Arabic", async ({ page }) => {
    await mockFamily(page);
    await prepareDevice(page, true);
    await openSpaceHome(page, "ar");
    await openStory(page, "ar", "Kindness");

    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByText("كوكب الأخلاق · Kindness")).toBeVisible();
    await expect(page.getByText("تقدّم المهمة")).toBeVisible();
    const home = await page.getByRole("button", { name: "البيت" }).boundingBox();
    const pet = await page.locator(".mp-console ~ .mp-pet").boundingBox();
    // Home at the start (right), the pet at the end (left).
    expect(home && pet && home.x > pet.x).toBe(true);

    await page.getByRole("button", { name: "البيت" }).click();
    await expect(page.getByRole("dialog", { name: "هل تريد مغادرة كوكب الأخلاق؟" })).toBeVisible();
    await page.getByRole("button", { name: "ابقَ هنا" }).click();
  });

  test("keeps the lesson journey's own look for a story of another planet", async ({ page }) => {
    await mockFamily(page);
    await prepareDevice(page, false);
    await openSpaceHome(page, "en");
    await openStory(page, "en", "Colours of the sky");

    await expect(page.getByRole("list", { name: "Lesson steps" })).toBeVisible();
    await expect(page.getByText("Hi Layla!")).toHaveCount(0);
    await expect(page.locator(".mp-cockpit")).toHaveCount(0);
  });
});
