import { test, expect, type Page } from "@playwright/test";

// The Arabic planet (Figma "Child World · 6–8", section 7) with synthetic data: the API answers are
// mocked. One mock gives the day's letter its questions, as the design draws them, and its
// recordings; one has neither. Other calls get a 404.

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

/** How long the pet may talk before the child's turn, when its clips are in the app. */
const PET_TALKS = 20000;

/** A word of the words level, spelled by its letters' names. */
const BAYT = {
  code: "W-BAYT",
  word: "بَيْت",
  meaning: { ar: "مكان نسكن فيه", en: "house" },
  letters: [
    ["L-BA", "ب", "Ba"],
    ["L-YA", "ي", "Ya"],
    ["L-TA", "ت", "Ta"],
  ].map(([code, letter, en]) => ({
    code,
    letter,
    name: { ar: en, en },
    nameAudioUrl: `/api/v1/arabic/letters/${code}/name`,
  })),
  meaningQuestion: {
    code: "M-BAYT",
    word: "بَيْت",
    choices: [
      { id: "a", ar: "مكان نسكن فيه", en: "house" },
      { id: "b", ar: "نكتب به", en: "pen" },
    ],
  },
  tries: 0,
  finished: false,
};

/** A second word, read right the first time: the step after a word must wait for the pet. */
const BAB = {
  ...BAYT,
  code: "W-BAB",
  word: "بَاب",
  meaning: { ar: "ندخل منه", en: "door" },
  letters: [
    ["L-BA", "ب", "Ba"],
    ["L-ALIF", "ا", "Alif"],
    ["L-BA", "ب", "Ba"],
  ].map(([code, letter, en]) => ({
    code,
    letter,
    name: { ar: en, en },
    nameAudioUrl: `/api/v1/arabic/letters/${code}/name`,
  })),
  meaningQuestion: {
    code: "M-BAB",
    word: "بَاب",
    choices: [
      { id: "a", ar: "ندخل منه", en: "door" },
      { id: "b", ar: "نكتب به", en: "pen" },
    ],
  },
};

/** A sentence of the sentences level, its gap's word left out. */
const SENTENCE = {
  code: "S-BAYT",
  words: ["أَسْكُنُ", "فِي", null, "كَبِيرٍ"],
  gap: 2,
  question: {
    code: "Q-GAP-BAYT",
    prompt: {
      ar: "اختاري الكلمة التي تكمل الجملة",
      en: "Choose the word that completes the sentence",
    },
    choices: [
      { id: "W-BAYT", ar: "بَيْت", en: "بَيْت" },
      { id: "W-QALAM", ar: "قَلَم", en: "قَلَم" },
      { id: "W-SHAMS", ar: "شَمْس", en: "شَمْس" },
    ],
  },
  tries: 0,
  finished: false,
};

type Saved = { path: string; body: { clientAttemptId: string; choice?: string } };

/** The family's API. "a" is always the right answer, and every new right step gives 5 XP. */
async function mockFamily(
  page: Page,
  {
    questions = true,
    failOnce = "",
    level = "letters" as "letters" | "words" | "sentences",
    finished = false,
    twoWords = false,
  } = {},
) {
  const saved: Saved[] = [];
  const played: string[] = [];
  let readings = 0;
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
  const letter = {
    code: "L-BA",
    letter: "ب",
    name: { ar: "باء", en: "Ba" },
    finished: false,
    ...(questions
      ? {
          nameAudioUrl: "/api/v1/arabic/letters/L-BA/name",
          audioUrl: "/api/v1/arabic/letters/L-BA/sound",
        }
      : {}),
  };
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
      progress: { letters: stage, words: stage, meanings: stage, sentences: stage },
    },
    [`/api/v1/children/${LAYLA}/planet-time/arabic`]: {
      limitMinutes: 30,
      usedSeconds: 600,
      over: false,
    },
    [`/api/v1/children/${LAYLA}/arabic/today`]:
      level === "words"
        ? { level, items: finished ? [] : [BAYT, ...(twoWords ? [BAB] : [])] }
        : level === "sentences"
          ? { level, items: [SENTENCE] }
          : { level, items: [questions ? { ...letter, questions: QUESTIONS } : letter] },
    meanings: { items: [MEANING] },
  };
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    // Ismail's recordings of the letter, and the letter's question's sound
    if (
      url.pathname.startsWith("/api/v1/arabic/letters/") ||
      url.pathname.startsWith("/api/v1/sounds/")
    ) {
      played.push(url.pathname);
      return route.fulfill({ body: silentWav(1), headers: { "Content-Type": "audio/wav" } });
    }
    const path = url.pathname.split("/arabic/")[1];
    // The gap: W-BAYT fills it, and the right answer gives the whole sentence
    if (path === "questions/Q-GAP-BAYT/answer") {
      const body = route.request().postDataJSON() as Saved["body"];
      saved.push({ path, body });
      const correct = body.choice === "W-BAYT";
      return route.fulfill({
        status: 201,
        json: {
          status: "success",
          attempt: { correct },
          reward: { xp: correct ? 5 : 0 },
          ...(correct
            ? { filled: { sentence: "أَسْكُنُ فِي بَيْتٍ كَبِيرٍ", en: "I live in a big house." } }
            : {}),
        },
      });
    }
    // A word or a sentence read aloud: not recognised the first time (the word's second letter,
    // or the sentence's last word, not heard as written), then right
    if (path === "words/W-BAB/attempts") {
      saved.push({ path, body: { clientAttemptId: "reading-bab" } });
      return route.fulfill({
        status: 201,
        json: {
          status: "success",
          attempt: { decision: "accepted" },
          tries: 1,
          reward: { xp: 5 },
        },
      });
    }
    if (path === "words/W-BAYT/attempts" || path === "sentences/S-BAYT/attempts") {
      readings += 1;
      saved.push({ path, body: { clientAttemptId: `reading-${readings}` } });
      const accepted = readings > 1;
      const marks = path.startsWith("words/")
        ? { words: [], letters: [1] }
        : { words: [3], letters: [] };
      return route.fulfill({
        status: 201,
        json: {
          status: "success",
          attempt: { decision: accepted ? "accepted" : "uncertain" },
          tries: readings,
          reward: { xp: accepted ? 5 : 0 },
          ...(accepted ? {} : { marks }),
        },
      });
    }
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
  return { saved, played };
}

/** A silent mono WAV of `seconds`, 8 kHz, 16-bit. */
function silentWav(seconds: number): Buffer {
  const rate = 8000;
  const data = rate * seconds * 2;
  const wav = Buffer.alloc(44 + data);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + data, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(data, 40);
  return wav;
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

// The words level records: a fake microphone.
test.use({
  permissions: ["microphone"],
  launchOptions: {
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
  },
});

test.describe("Arabic planet", () => {
  test("greets, meets the day's letter, then goes through its steps to the celebration", async ({
    page,
  }) => {
    // With the pet's clips in the app, it talks before each sound.
    test.slow();
    const { saved, played } = await mockFamily(page);
    await prepareDevice(page, false);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");

    await expect(page.getByText("Arabic planet · Letter ب")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Hi Layla!" })).toBeVisible();
    await expect(page.getByText("Let’s start learning on the Arabic planet!")).toBeVisible();

    // The pet shows the new letter and plays its name, then its sound; nothing is saved.
    await expect(page.getByRole("heading", { level: 1, name: /Here is a new letter/ })).toBeFocused(
      {
        timeout: 8000,
      },
    );
    await expect(page.locator(".ap-meet-letter")).toHaveText("ب");
    await expect(page.getByText("Ba", { exact: true })).toBeVisible();
    await expect
      .poll(() => played)
      .toEqual(["/api/v1/arabic/letters/L-BA/name", "/api/v1/arabic/letters/L-BA/sound"]);
    await page.getByRole("button", { name: "Next" }).click();

    // A wrong answer locks nothing: the pet encourages, and another tap answers.
    await expect(page.getByRole("heading", { level: 1, name: /which letter/ })).toBeFocused();
    // Strict like the Quran planet: the answers wait until the letter's sound has played.
    await expect(page.getByRole("radio", { name: "حرف التاء ت" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(page.getByRole("button", { name: "Play again" })).toBeVisible({
      timeout: PET_TALKS,
    });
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
    // Tracing waits for the letter's sound.
    await expect(page.getByRole("button", { name: "I traced it" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Play again" })).toBeVisible({
      timeout: PET_TALKS,
    });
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
    const { saved } = await mockFamily(page, {
      questions: false,
      failOnce: "letters/L-BA/complete",
    });
    await prepareDevice(page, true);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");

    // The plan's time on this planet, running while the child is here
    const timer = page.locator(".mp-clock");
    await expect(timer).toHaveText(/Time left:? ?(20:00|19:\d\d)/);
    await expect(timer).toContainText("19:");

    // Without questions the tracing follows the letter, without a pointer too. A failed save is
    // sent again as the same step.
    await expect(page.locator(".mp-progress-step")).toHaveCount(3);
    await expect(page.locator(".ap-audio")).toHaveCount(0);
    await page.getByRole("button", { name: "Next" }).click();
    // Tracing waits until the pet has said what to do.
    await expect(page.locator(".ap-trace-keys")).toBeEnabled({ timeout: PET_TALKS });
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
    await expect(page.getByText("You stopped at step 3. Shall we carry on?")).toBeVisible();
    await page.getByRole("button", { name: "Start over" }).click();
    await expect(page.locator(".ap-meet-letter")).toBeVisible();
  });

  test("speaks to a girl in Arabic, mirrored, and moves between answers with the arrows", async ({
    page,
  }) => {
    await mockFamily(page);
    await prepareDevice(page, true);
    await openSpaceHome(page, "ar");
    await openPlanet(page, "ar");

    await expect(page.getByText("كوكب العربية · حرف ب")).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 1, name: "هذا حرف جديد. استمعي إلى اسمه، ثم إلى صوته." }),
    ).toBeVisible();
    await page.getByRole("button", { name: "التالي" }).click();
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

test.describe("Arabic planet, words level", () => {
  test("spells the word by its letters, then the child reads it, then its meaning", async ({
    page,
  }) => {
    // With the pet's clips in the app, it talks between the steps.
    test.slow();
    const { saved, played } = await mockFamily(page, { level: "words" });
    await prepareDevice(page, true);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");

    await expect(page.getByText("Arabic planet · Reading")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Read the word" })).toBeVisible();
    // Each letter's name is said in order, then the child's turn comes.
    await expect
      .poll(() => played)
      .toEqual([
        "/api/v1/arabic/letters/L-BA/name",
        "/api/v1/arabic/letters/L-YA/name",
        "/api/v1/arabic/letters/L-TA/name",
      ]);
    const read = page.getByRole("button", { name: "Read it aloud" });
    await expect(read).toBeEnabled({ timeout: PET_TALKS });
    await expect(page.getByText("Now you read it! Tap the microphone.")).toBeVisible();

    // Not recognised: the letter not heard as written is coloured, and the pet says the word again.
    await read.click();
    await page.getByRole("button", { name: "Stop" }).click();
    await expect(page.getByText("Look at the coloured part, and listen once more.")).toBeVisible();
    await expect(page.locator(".ap-spelled.is-wrong")).toHaveText("ي");
    await expect(read).toBeEnabled({ timeout: PET_TALKS });
    await read.click();
    await expect(page.locator(".ap-spelled.is-wrong")).toHaveCount(0);
    await page.getByRole("button", { name: "Stop" }).click();
    await expect(page.getByText("Nice reading! Let's continue!")).toBeVisible();

    // Then the word's meaning, and the lesson is over.
    await expect(page.getByText("Arabic planet · Word meaning")).toBeVisible({
      timeout: PET_TALKS,
    });
    await page.getByRole("radio", { name: "house" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Lesson complete!" })).toBeVisible();
    expect(saved.map(({ path }) => path)).toEqual([
      "words/W-BAYT/attempts",
      "words/W-BAYT/attempts",
      "meanings/M-BAYT/answer",
    ]);
  });
});

test.describe("Arabic planet, words level, two words", () => {
  test("spells the next word once, after the pet has spoken: never two voices", async ({
    page,
  }) => {
    test.slow();
    const { played } = await mockFamily(page, { level: "words", twoWords: true });
    await prepareDevice(page, true);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");

    const read = page.getByRole("button", { name: "Read it aloud" });
    await expect(read).toBeEnabled({ timeout: PET_TALKS });
    await read.click();
    await page.getByRole("button", { name: "Stop" }).click();
    await expect(read).toBeEnabled({ timeout: PET_TALKS });
    await read.click();
    await page.getByRole("button", { name: "Stop" }).click();
    await expect(page.getByText("Arabic planet · Word meaning")).toBeVisible({
      timeout: PET_TALKS,
    });
    await page.getByRole("radio", { name: "house" }).click();

    // The second word: its letters are said once each, only after "Let's spell this word"
    await expect(page.getByRole("heading", { level: 1, name: "Read the word" })).toBeVisible({
      timeout: PET_TALKS,
    });
    await expect(read).toBeEnabled({ timeout: PET_TALKS });
    expect(played.slice(3)).toEqual([
      "/api/v1/arabic/letters/L-BA/name",
      "/api/v1/arabic/letters/L-ALIF/name",
      "/api/v1/arabic/letters/L-BA/name",
    ]);
  });
});

test.describe("Arabic planet, sentences level", () => {
  test("the child fills the gap, the pet reads the sentence, then the child reads it", async ({
    page,
  }) => {
    test.slow();
    const { saved } = await mockFamily(page, { level: "sentences" });
    await prepareDevice(page, true);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");

    await expect(page.getByText("Arabic planet · Sentences")).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 1, name: "Choose the word that completes the sentence" }),
    ).toBeVisible();
    await expect(page.getByText("Which word completes the sentence? Tap it!")).toBeVisible();

    // A wrong word: try again, and the gap stays empty.
    await page.getByRole("radio", { name: "قَلَم" }).click();
    await expect(page.getByText("Try again!", { exact: true })).toBeVisible();
    await page.getByRole("radio", { name: "بَيْت" }).click();

    // The gap is filled, the pet reads it, then it is the child's turn.
    await expect(page.getByRole("heading", { level: 1, name: "Read the sentence" })).toBeVisible();
    await expect(page.locator(".ap-gap.is-filled")).toHaveText("بَيْتٍ");
    await expect(page.getByText("I live in a big house.")).toBeVisible();
    const read = page.getByRole("button", { name: "Read it aloud" });
    await expect(read).toBeEnabled({ timeout: PET_TALKS });

    // Not recognised (the last word coloured), then read right: the lesson is over.
    await read.click();
    await page.getByRole("button", { name: "Stop" }).click();
    await expect(page.getByText("Look at the coloured part, and listen once more.")).toBeVisible();
    await expect(page.locator(".ap-sentence .is-wrong")).toHaveText("كَبِيرٍ");
    await expect(read).toBeEnabled({ timeout: PET_TALKS });
    await read.click();
    await page.getByRole("button", { name: "Stop" }).click();
    await expect(page.getByText("Nice reading! Let's continue!")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Lesson complete!" })).toBeVisible({
      timeout: PET_TALKS,
    });
    expect(saved.map(({ path, body }) => [path, body.choice])).toEqual([
      ["questions/Q-GAP-BAYT/answer", "W-QALAM"],
      ["questions/Q-GAP-BAYT/answer", "W-BAYT"],
      ["sentences/S-BAYT/attempts", undefined],
      ["sentences/S-BAYT/attempts", undefined],
    ]);
  });
});

test.describe("Arabic planet, the level finished", () => {
  test("says well done, and that new lessons come with the next level", async ({ page }) => {
    await mockFamily(page, { level: "words", finished: true });
    await prepareDevice(page, true);
    await openSpaceHome(page, "en");
    await openPlanet(page, "en");

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "You finished all the Arabic of your level, Layla!",
      }),
    ).toBeVisible();
    await expect(page.getByText("Well done! New lessons come with your next level.")).toBeVisible();
    await page.getByRole("link", { name: "Back to space" }).click();
    await expect(page).toHaveURL(/\/en\/today$/);
  });
});
