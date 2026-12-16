import { test, expect, type Page } from "@playwright/test";

// The Story planet (Figma "Child World · 6–8", section 11) with synthetic data: the API answers are
// mocked, and the story's "video" is a few silent seconds.

const LAYLA = "c00000000000000000000001";
const RAIN = "a00000000000000000000001";
const SECONDS = 4;

const story = (id: string, title: string, format: string) => ({
  _id: id,
  title,
  type: "story",
  domain: "future_skills",
  material: { format },
});

/** Silence the browser can play: a WAV file of 8-bit samples. */
function silence(seconds: number): Buffer {
  const rate = 8000;
  const size = rate * seconds;
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + size, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate, 28);
  head.writeUInt16LE(1, 32);
  head.writeUInt16LE(8, 34);
  head.write("data", 36);
  head.writeUInt32LE(size, 40);
  return Buffer.concat([head, Buffer.alloc(size, 128)]);
}

type Options = { stories?: object[]; reportStatus?: number; failing?: "media" | "complete" };

/** The family's API: what the planet sent to it. */
async function mockFamily(page: Page, options: Options = {}) {
  const { reportStatus = 201 } = options;
  const stories = options.stories ?? [
    story("a00000000000000000000002", "A story to read", "pdf"),
    story(RAIN, "The little rain cloud", "video"),
  ];
  // `failing` is the request that fails, until the test clears it.
  const api = { reports: [] as unknown[], completed: 0, failing: options.failing };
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
    "/api/v1/content": { items: stories },
  };
  await page.route("**/api/v1/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === `/api/v1/content/${RAIN}/media`) {
      if (api.failing === "media") return route.fulfill({ status: 500, json: { message: "No" } });
      return route.fulfill({ contentType: "audio/wav", body: silence(SECONDS) });
    }
    if (pathname === `/api/v1/children/${LAYLA}/stories/${RAIN}/complete`) {
      if (api.failing === "complete")
        return route.fulfill({ status: 500, json: { message: "No" } });
      api.completed += 1;
      const xp = api.completed === 1 ? 15 : 0;
      return route.fulfill({ json: { status: "success", reward: { xp } } });
    }
    if (pathname === `/api/v1/content/${RAIN}/reports`) {
      api.reports.push(route.request().postDataJSON());
      return route.fulfill({ status: reportStatus, json: { status: "success", message: "" } });
    }
    const answer = answers[pathname];
    if (answer) return route.fulfill({ json: { status: "success", ...answer } });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return api;
}

/** Layla's rocket is by the Story planet; `greeted` says the planet greeted her today. */
async function prepareDevice(page: Page, greeted: boolean) {
  await page.addInitScript(
    ([child, greetedToday]) => {
      if (sessionStorage.getItem("e2e-prepared")) return;
      sessionStorage.setItem("e2e-prepared", "1");
      localStorage.setItem("tibyan.home.v1", JSON.stringify({ planet: { [child]: "story" } }));
      localStorage.setItem("tibyan.pets.v1", JSON.stringify({ [child]: "cat" }));
      const now = new Date();
      const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      if (greetedToday) {
        localStorage.setItem(
          "tibyan.planetGreetings.v1",
          JSON.stringify({ [`${child}:story`]: day }),
        );
      }
    },
    [LAYLA, greeted] as const,
  );
}

/** From the Space home, through the planet the rocket is parked by. */
async function openPlanet(page: Page, locale: "en" | "ar") {
  await page
    .getByRole("button", { name: /Story|قصة/ })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/story$`), { timeout: 20000 });
}

async function enter(page: Page, locale: "en" | "ar") {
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
  await openPlanet(page, locale);
}

const paused = (page: Page) => page.locator("video").evaluate((v: HTMLVideoElement) => v.paused);

test.describe("Story planet", () => {
  test("greets, plays the newest video story, then celebrates in green", async ({ page }) => {
    const api = await mockFamily(page);
    await prepareDevice(page, false);
    await enter(page, "en");

    await expect(page.getByText("Story planet · The little rain cloud")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Hi Layla!" })).toBeVisible();
    await expect(page.getByText("Let’s watch a story together!")).toBeVisible();
    await expect(page.locator(".sp-play")).toHaveCSS("background-color", "rgb(113, 227, 171)");
    await expect(page.getByRole("progressbar", { name: "Story progress" })).toBeVisible({
      timeout: 8000,
    });

    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.getByRole("button", { name: "Pause" }).click();
    await page.getByRole("button", { name: "Play", exact: true }).click();

    // Repeat plays it again instead of the celebration, and the story is recorded once.
    await page.getByRole("button", { name: "Play again" }).click({ timeout: 15000 });
    await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Play again" })).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("heading", { level: 1, name: "Lesson complete!" })).toBeFocused({
      timeout: 10000,
    });
    await expect(page.locator(".mp-celebration.is-story .cw-reveal-trail")).toHaveCount(8);
    await expect(page.getByText("+15", { exact: true })).toBeVisible({ timeout: 10000 });
    expect(api.completed).toBe(1);

    await page.getByRole("button", { name: "Go to the next planet" }).click();
    await expect(page).toHaveURL(/\/en\/today$/);
    const home = await page.evaluate(() => localStorage.getItem("tibyan.home.v1"));
    expect(JSON.parse(home ?? "{}").planet).toEqual({ [LAYLA]: "arabic" });
  });

  test("pauses for the report, sends it, and goes on with the story", async ({ page }) => {
    const api = await mockFamily(page);
    await prepareDevice(page, true);
    await enter(page, "en");
    await page.getByRole("button", { name: "Play", exact: true }).click();

    const more = page.getByRole("button", { name: "More" });
    await more.click();
    expect(await paused(page)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Report content" })).toHaveCount(0);
    expect(await paused(page)).toBe(false);

    await more.click();
    await page.getByRole("button", { name: "Report content" }).click();
    const sheet = page.getByRole("dialog", { name: "Report content" });
    await expect(sheet.getByRole("button", { name: "Submit" })).toBeDisabled();
    await expect(sheet.getByLabel("When did it appear?")).toHaveValue(/^At 0:0\d in the video$/);
    await sheet.getByLabel("What is the problem?").fill("A loud sound");
    await sheet.getByRole("button", { name: "Submit" }).click();

    const thanks = page.getByRole("dialog", { name: "Thank you!" });
    await expect(thanks.getByText(/We got your report/)).toBeVisible();
    expect(api.reports).toEqual([
      {
        reason: "other",
        details: expect.stringMatching(/^A loud sound\nAt 0:0\d in the video$/) as string,
      },
    ]);
    expect(await paused(page)).toBe(true);
    await thanks.getByRole("button", { name: "Back to the story" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(more).toBeFocused();
    expect(await paused(page)).toBe(false);
  });

  test("says so when the report was not sent, or was sent before", async ({ page }) => {
    await mockFamily(page, { reportStatus: 409 });
    await prepareDevice(page, true);
    await enter(page, "en");
    await page.getByRole("button", { name: "More" }).click();
    await page.getByRole("button", { name: "Report content" }).click();
    await page.getByLabel("What is the problem?").fill("A loud sound");
    await page.getByRole("button", { name: "Submit" }).click();
    await expect(page.getByText(/You already told us/)).toBeVisible();
    await page.getByRole("button", { name: "Close" }).click();

    // A child's own login is refused today.
    await page.route("**/reports", (route) =>
      route.fulfill({ status: 403, json: { message: "Forbidden" } }),
    );
    await page.getByRole("button", { name: "More" }).click();
    await page.getByRole("button", { name: "Report content" }).click();
    await page.getByLabel("What is the problem?").fill("A loud sound");
    await page.getByRole("button", { name: "Submit" }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // It was not playing, so it waits.
    expect(await paused(page)).toBe(true);
  });

  test("asks before leaving in Arabic, and goes on from the same place", async ({ page }) => {
    const api = await mockFamily(page, { failing: "complete" });
    await prepareDevice(page, true);
    await enter(page, "ar");
    const bar = page.getByRole("progressbar");
    await page.getByRole("button", { name: "تشغيل", exact: true }).click();
    await expect
      .poll(async () => Number(await bar.getAttribute("aria-valuenow")))
      .toBeGreaterThan(20);

    await page.getByRole("button", { name: "البيت" }).click();
    const leave = page.getByRole("dialog");
    expect(await paused(page)).toBe(true);
    await leave.getByRole("button", { name: "غادري إلى البيت" }).click();
    await expect(page).toHaveURL(/\/ar\/today$/);
    await openPlanet(page, "ar");
    await expect
      .poll(async () => Number(await bar.getAttribute("aria-valuenow")))
      .toBeGreaterThan(20);
    expect(await paused(page)).toBe(true);

    // The story that could not be recorded is sent again.
    await page.getByRole("button", { name: "تشغيل", exact: true }).click();
    await expect(page.getByRole("alert")).toBeVisible({ timeout: 15000 });
    api.failing = undefined;
    await page.locator(".sp-failed").getByRole("button").click();
    await expect(page.locator(".mp-celebration.is-story")).toBeVisible({ timeout: 10000 });
  });

  test("tries the video again after it failed", async ({ page }) => {
    const api = await mockFamily(page, { failing: "media" });
    await prepareDevice(page, true);
    await enter(page, "en");
    await expect(page.getByRole("alert")).toBeVisible();
    api.failing = undefined;
    await page.getByRole("button", { name: "Try again" }).click();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  });

  test("says there are no stories yet, with a way back", async ({ page }) => {
    await mockFamily(page, { stories: [story(RAIN, "A story to read", "pdf")] });
    await prepareDevice(page, true);
    await enter(page, "en");
    await expect(page.getByText("No stories here yet")).toBeVisible();
    await page.getByRole("link", { name: "Back to space" }).click();
    await expect(page).toHaveURL(/\/en\/today$/);
  });
});
