import { test, expect, type Page } from "./test";
import { silence } from "./silence";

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
async function mockFamily(
  page: Page,
  {
    lesson = true,
    failOnce = false,
    content = LESSON as object,
    time = [] as object[],
    seconds = 4,
  } = {},
) {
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
    ...(lesson ? { [`/api/v1/children/${LAYLA}/faith/lesson`]: { lesson: content } } : {}),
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
    if (pathname.endsWith("/planet-time/faith") && time.length > 0) {
      const answer = route.request().method() === "POST" ? time[0] : time.at(-1);
      return route.fulfill({ json: { status: "success", ...answer } });
    }
    if (pathname === "/api/v1/content/wudu/media") {
      return route.fulfill({ contentType: "audio/wav", body: silence(seconds) });
    }
    if (pathname === "/api/v1/content/wudu/reports") {
      saved.push({ code: "REPORT", body: route.request().postDataJSON() as Saved["body"] });
      return route.fulfill({ status: 201, json: { status: "success", report: { id: "r1" } } });
    }
    if (pathname.endsWith("/faith/lesson/complete")) {
      saved.push({ code: "VIDEO", body: route.request().postDataJSON() as Saved["body"] });
      return route.fulfill({ json: { status: "success", reward: { xp: 15 } } });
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

  test("is closed when the family's custom plan does not have it", async ({ page }) => {
    await mockFamily(page, { time: [{ limitMinutes: 0, usedSeconds: 0, over: true }] });
    await prepareDevice(page, true);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");
    await expect(
      page.getByRole("heading", { level: 1, name: "This planet isn’t in your plan" }),
    ).toBeVisible();
  });

  test("closes after the step under way when the plan's time is up, until tomorrow", async ({
    page,
  }) => {
    const over = { limitMinutes: 10, usedSeconds: 600, over: true };
    // It is not used up yet when the planet opens
    const time: object[] = [over, { ...over, usedSeconds: 590, over: false }];
    const saved = await mockFamily(page, { time });
    await prepareDevice(page, true);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");
    await page.getByRole("radio", { name: "Our hands" }).click();
    const closed = page.getByRole("heading", { level: 1, name: "Time’s up for today" });
    await expect(closed).toBeFocused();
    expect(saved).toHaveLength(1);
    time.pop();
    await page.getByRole("link", { name: "Back to space" }).click();
    await openPlanet(page, "en");
    await expect(closed).toBeVisible();
    await expect(page.getByRole("radio")).toHaveCount(0);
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

  const playing = (page: Page) =>
    page.locator("video").evaluate((video: HTMLVideoElement) => !video.paused);

  test("stops the video for a question, and goes on after the right answer", async ({ page }) => {
    const [first, next] = LESSON.questions;
    const content = {
      ...LESSON,
      video: { durationSeconds: 4 },
      questions: [next, { ...first, audioUrl: undefined, at: 1.5 }],
    };
    const saved = await mockFamily(page, { content });
    await prepareDevice(page, true);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");

    await page.getByRole("button", { name: "Play", exact: true }).click();
    // The video fills the window, not only its sound
    const [video, frame] = await Promise.all([
      page.locator("video").boundingBox(),
      page.locator(".mp-window").boundingBox(),
    ]);
    expect(video?.width).toBeGreaterThan((frame?.width ?? 0) * 0.8);
    expect(video?.height).toBeGreaterThan((frame?.height ?? 0) * 0.7);
    await expect(page.getByRole("heading", { level: 1, name: /wash first/ })).toBeFocused();
    expect(await playing(page)).toBe(false);
    await page.getByRole("radio", { name: "Our feet" }).click();
    await expect(page.getByText("Try again, Layla!")).toBeVisible();
    expect(await playing(page)).toBe(false);
    await page.getByRole("radio", { name: "Our hands" }).click();
    await expect.poll(() => playing(page)).toBe(true);
    await expect(page.getByRole("radio")).toHaveCount(0);

    // The question without a moment comes after the video
    await expect(page.getByRole("heading", { level: 1, name: /comes next/ })).toBeFocused();
    await page.getByRole("radio", { name: "Rinse our mouth" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Lesson complete!" })).toBeVisible();
    expect(saved.map(({ code }) => code)).toEqual(["Q-FIRST", "Q-FIRST", "Q-NEXT"]);
  });

  test("reports the lesson's video from its ⋯, which pauses it", async ({ page }) => {
    const saved = await mockFamily(page, {
      content: { ...LESSON, video: { durationSeconds: 4 }, questions: [] },
    });
    await prepareDevice(page, true);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect.poll(() => playing(page)).toBe(true);
    await page.getByRole("button", { name: "More" }).click();
    expect(await playing(page)).toBe(false);
    await page.getByRole("button", { name: "Report content" }).click();
    await page.getByRole("textbox", { name: "What is the problem?" }).fill("A scary sound");
    await page.getByRole("button", { name: "Submit" }).click();
    await expect(page.getByText("Our team will check this lesson soon.")).toBeVisible();
    expect(saved.find(({ code }) => code === "REPORT")?.body).toMatchObject({ reason: "other" });
    await page.getByRole("button", { name: "Back to the lesson" }).click();
    await expect.poll(() => playing(page)).toBe(true);
  });

  test("watches the lesson's video in cinema mode and fullscreen", async ({ page }) => {
    await mockFamily(page, {
      content: { ...LESSON, video: { durationSeconds: 30 }, questions: [] },
      seconds: 30,
    });
    await prepareDevice(page, true);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    const cockpit = page.locator("main.mp-cockpit");
    const cinema = page.getByRole("button", { name: "Cinema mode" });
    const full = page.getByRole("button", { name: "Fullscreen" });

    // Cinema: the video fills the screen's width, and Play stays under it
    const before = (await page.locator("video").boundingBox())?.width ?? 0;
    await cinema.click();
    await expect(cockpit).toHaveClass(/is-cinema/);
    await expect(cinema).toHaveAttribute("aria-pressed", "true");
    const wide = (await page.locator("video").boundingBox())?.width ?? 0;
    expect(wide).toBeGreaterThan(before);
    await expect(page.locator(".mp-plate")).toBeHidden();
    await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await cinema.click();
    await expect(cockpit).not.toHaveClass(/is-cinema/);

    // The timeline hides a few seconds after the last touch while it plays, and a touch shows it
    const timeline = page.locator(".sp-timeline");
    await expect(timeline).toHaveCSS("opacity", "1");
    await page.mouse.move(5, 5);
    await expect(timeline).toHaveCSS("opacity", "0", { timeout: 6000 });
    await page.mouse.move(200, 150);
    await expect(timeline).toHaveCSS("opacity", "1");

    // Fullscreen: the cockpit, so the questions and Play go with it, in the cinema look
    await full.click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement?.tagName)).toBe("MAIN");
    await expect(cockpit).toHaveClass(/is-cinema/);
    await expect(full).toHaveAttribute("aria-pressed", "true");
    // No console, Home or pet under the video; Play floats over it only after a touch
    await expect(page.getByRole("button", { name: "Home" })).toBeHidden();
    await expect(page.locator("main > .mp-pet")).toBeHidden();
    const pause = page.locator(".sp-play");
    await expect(pause).toHaveCSS("opacity", "0", { timeout: 6000 });
    await page.mouse.move(300, 200);
    await expect(pause).toHaveCSS("opacity", "1");
    await full.click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
    await expect(cockpit).not.toHaveClass(/is-cinema/);
  });

  test("finishes a lesson that is only a video", async ({ page }) => {
    const saved = await mockFamily(page, {
      content: { ...LESSON, video: { durationSeconds: 4 }, questions: [] },
    });
    await prepareDevice(page, true);
    await openSpaceHome(page, "ar");
    await openPlanet(page, "ar");
    await page.getByRole("button", { name: "تشغيل", exact: true }).click();
    await expect.poll(() => saved.length, { timeout: 15000 }).toBe(1);
    expect(saved[0]).toEqual({ code: "VIDEO", body: { lessonId: "wudu" } });
    await expect(page.locator(".mp-celebration.is-faith")).toBeVisible();
  });

  /** One question with four answers, in a plan with a clock. */
  const oneQuestion = (prompt: string, answer: string) => ({
    content: {
      ...LESSON,
      questions: [
        {
          code: "Q-FIT",
          prompt: { en: prompt, ar: prompt },
          audioUrl: "/api/v1/sounds/fit",
          choices: ["a", "b", "c", "d"].map((id) => ({
            id,
            en: `${answer} ${id}`,
            ar: `${answer} ${id}`,
          })),
        },
      ],
    },
    time: [{ limitMinutes: 30, usedSeconds: 600, over: false }],
  });
  const SCREENS = [
    [1366, 650],
    [1280, 710],
    [1024, 768],
    [844, 390],
    [667, 375],
    [390, 844],
  ] as const;
  /** How far the question's window and the page scroll. */
  const scrolls = (page: Page) =>
    page.evaluate(() => {
      const over = (node: Element) => node.scrollHeight - node.clientHeight;
      return {
        window: over(document.querySelector(".mp-step")!),
        page: over(document.documentElement),
      };
    });

  test("shows a whole question with four answers on every screen, under the clock", async ({
    page,
  }) => {
    await mockFamily(
      page,
      oneQuestion(
        "Your friend dropped all of her crayons and she looks sad. What is the kindest thing to do?",
        "Help her pick up every crayon",
      ),
    );
    await prepareDevice(page, true);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");
    const heading = page.getByRole("heading", { level: 1, name: /crayons/ });
    await expect(heading).toBeVisible();
    for (const [width, height] of SCREENS) {
      await page.setViewportSize({ width, height });
      const screen = `${width}x${height}`;
      await expect.poll(() => scrolls(page), screen).toEqual({ window: 0, page: 0 });
      await expect(page.getByRole("radio").last(), screen).toBeInViewport({ ratio: 1 });
      const clock = (await page.locator(".mp-clock").boundingBox())!;
      const question = (await heading.boundingBox())!;
      expect(clock.y + clock.height, screen).toBeLessThanOrEqual(question.y);
    }
  });

  test("never cuts a word of an answer in two", async ({ page }) => {
    const words = ["Our hands", "Kindness", "Thankfulness"];
    const { content, time } = oneQuestion("What comes first?", "");
    const [question] = content.questions;
    const choices = words.map((word, i) => ({ id: String(i), en: word, ar: word }));
    await mockFamily(page, {
      content: { ...content, questions: [{ ...question, choices }] },
      time,
    });
    await prepareDevice(page, true);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");
    await expect(page.getByRole("radio")).toHaveCount(3);
    /** The words on more than one line, or out of their answer. */
    const cut = () =>
      page.getByRole("radio").evaluateAll((answers) =>
        answers.flatMap((answer) => {
          const text = answer.querySelector(".mp-answer-word")!.firstChild as Text;
          const card = answer.getBoundingClientRect();
          return [...text.data.matchAll(/\S+/g)].flatMap(({ 0: word, index }) => {
            const range = document.createRange();
            range.setStart(text, index);
            range.setEnd(text, index + word.length);
            const lines = [...range.getClientRects()];
            const inside = lines.every(({ left, right }) => left > card.left && right < card.right);
            return lines.length === 1 && inside ? [] : [word];
          });
        }),
      );
    for (const [width, height] of SCREENS) {
      await page.setViewportSize({ width, height });
      const screen = `${width}x${height}`;
      await expect.poll(cut, screen).toEqual([]);
      await expect.poll(() => scrolls(page), screen).toEqual({ window: 0, page: 0 });
    }
  });

  test("scrolls the page, never the question's window, for the longest question", async ({
    page,
  }) => {
    // The API's longest question: 500 letters
    await mockFamily(
      page,
      oneQuestion("What do we do? ".repeat(33), "We wash our hands ".repeat(6)),
    );
    await prepareDevice(page, true);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");
    const heading = page.getByRole("heading", { level: 1, name: /What do we do/ });
    await expect(heading).toBeVisible();
    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(async () => (await scrolls(page)).page).toBeGreaterThan(0);
    expect((await scrolls(page)).window).toBe(0);
    await page.mouse.wheel(0, 5000);
    await expect(page.getByRole("button", { name: "Home" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("radio").last()).toBeInViewport({ ratio: 1 });
    // A larger screen again: the page is one screen high again when the question fits
    await page.setViewportSize({ width: 1920, height: 1080 });
    await expect.poll(() => scrolls(page)).toEqual({ window: 0, page: 0 });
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
