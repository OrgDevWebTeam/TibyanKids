import { test, expect, type Page } from "@playwright/test";

// The placement test comes first, before the pet and the planets, and only the first time. The API leads
// it: each answer or reading gives the next item. Synthetic data: the API's answers are mocked, and
// the ayah's text is a placeholder, not Quranic text. Calls the test does not answer get a 404.

const LAYLA = "c00000000000000000000001";

type Track = "arabic" | "quran";
type Options = {
  placed?: boolean;
  levelConfirmed?: boolean;
  pet?: boolean;
  /** The Arabic part was left at its second item. */
  resumed?: boolean;
  /** The first reading of the ayah is not clear. */
  unclear?: boolean;
  /** The choices of its questions, in place of `CHOICES`. */
  choices?: typeof CHOICES;
};

const CHOICES = [
  { id: "b", en: "Moon", ar: "قمر" },
  { id: "a", en: "Sun", ar: "شمس" },
];
/** Four choices of the bank, on the mocked item they belong to: AR-W-3 has its widest words. */
const FOUR_CHOICES = [
  { code: "AR-L-2", resumed: false, texts: ["ح", "خ", "ج", "ه"] },
  { code: "AR-L-3", resumed: false, texts: ["س", "ض", "ط", "ص"] },
  { code: "AR-W-3", resumed: true, texts: ["جُلُوس", "مَجْلِس", "جَالِس", "جَلَسَ"] },
];
const AYAH = {
  surah: 112,
  ayah: 1,
  surahName: { en: "Test surah", ar: "تجريبية" },
  text: "نص تجريبي",
};
const ITEMS = {
  arabic: [
    {
      code: "AR-1",
      kind: "listen_choice",
      step: "letters",
      prompt: { en: "Listen. Which one?", ar: "لنستمع. أيها؟" },
      audioUrl: "/api/v1/arabic/letters/L-KHA/sound",
      choices: CHOICES,
    },
    {
      code: "AR-2",
      kind: "choice",
      step: "words",
      prompt: { en: "Join the letters", ar: "لنجمع الحروف" },
      text: "شَ + مْ + س",
      choices: CHOICES,
    },
    {
      code: "AR-3",
      kind: "read_word",
      step: "reading",
      prompt: { en: "Read this word out loud", ar: "لنقرأ هذه الكلمة" },
      word: "شَمْس",
      seconds: 30,
      readAgain: false,
    },
  ],
  quran: [
    {
      code: "QC-1",
      kind: "choice",
      step: "quran_circle",
      prompt: { en: "Which word is here?", ar: "أي كلمة هنا؟" },
      ayah: { ...AYAH, ayah: 2 },
      choices: CHOICES,
    },
    {
      code: "QP-1",
      kind: "read_ayah",
      step: "passage",
      prompt: { en: "Read from the mushaf", ar: "لنقرأ من المصحف" },
      ayah: AYAH,
      seconds: 60,
      readAgain: false,
    },
  ],
};

/** Layla's family, with a Quran task today and the placement state given. */
async function mockFamily(
  page: Page,
  {
    placed = false,
    levelConfirmed = false,
    pet = true,
    resumed = false,
    unclear = false,
    choices,
  }: Options = {},
) {
  const calls = {
    placementStarted: [] as string[],
    planned: 0,
    answers: [] as unknown[],
    /** Each reading: the item, and whether a sound came with it. */
    readings: [] as { code: string; audio: boolean }[],
  };
  const done = { quran: placed, arabic: placed };
  /** Each part's open item. */
  const at = { arabic: resumed ? 1 : 0, quran: 0 };
  const open = (track: Track, extra: object = {}) => ({
    placement: {
      id: track,
      track,
      status: "in_progress",
      item: {
        ...ITEMS[track][at[track]],
        ...(choices && { choices }),
        ...extra,
      },
    },
  });
  /** The next item, or the end of the part. */
  const next = (track: Track) => {
    at[track] += 1;
    if (at[track] < ITEMS[track].length) return open(track);
    done[track] = true;
    const follows = track === "arabic" && !levelConfirmed ? "quran" : null;
    return {
      placement: {
        id: track,
        track,
        status: "completed",
        next: follows,
        ...(follows ? {} : { level: "intermediate" }),
      },
      reward: { xp: 10 },
    };
  };
  const session = {
    id: "s0000000000000000000001",
    surah: 112,
    ayatInSurah: 4,
    status: "active",
    currentAyah: 1,
    secondsLeft: 600,
    forTeacher: [],
    tries: [],
  };
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const ok = (body: object) => route.fulfill({ json: { status: "success", ...body } });
    const base = `/api/v1/children/${LAYLA}`;

    if (path === "/api/v1/auth/login") {
      return ok({
        token: "e2e-parent-token",
        user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
        family: { id: "f00000000000000000000001" },
      });
    }
    const layla = {
      id: LAYLA,
      name: "Layla",
      gender: "female",
      dateOfBirth: "2019-05-01T00:00:00.000Z",
      ageBand: "6-8",
      status: "active",
      hasPin: true,
    };
    if (path === "/api/v1/children") return ok({ children: [layla] });
    // The Quran planet reads the child on its own (a QR child cannot read the family's list).
    if (path === base) return ok({ child: layla });
    if (path === `/api/v1/consents/${LAYLA}`) {
      return ok({ consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }] });
    }
    if (path === `${base}/pin/verify`) return ok({ ok: true });
    if (path === "/api/v1/quran/ayat") {
      return ok({
        ayat: [1, 2, 3, 4].map((ayah) => ({
          surah: 112,
          ayah,
          surahNameAr: "سورة تجريبية",
          surahNameEn: "Test surah",
          text: "نص تجريبي",
        })),
      });
    }
    if (path === `${base}/today`) {
      calls.planned += 1;
      return ok({
        plan: {
          date: "2026-12-11",
          timeZone: "Asia/Amman",
          items: [
            { kind: "ayah", reasonRule: "continue_quran", surah: 112, ayah: 1, text: "نص تجريبي" },
          ],
        },
      });
    }
    if (path === `${base}/placement` && request.method() === "GET") {
      return ok({
        tracks: (["arabic", "quran"] as const).map((track) =>
          done[track]
            ? { track, status: "completed", id: track }
            : { track, status: "not_started" },
        ),
      });
    }
    if (path === `${base}/placement` && request.method() === "POST") {
      const { track } = request.postDataJSON() as { track: Track };
      calls.placementStarted.push(track);
      if (levelConfirmed && track === "quran") {
        const message = "Quran level changes require teacher confirmation";
        return route.fulfill({ status: 409, json: { message } });
      }
      return ok(open(track));
    }
    for (const track of ["arabic", "quran"] as const) {
      if (path === `${base}/placement/${track}/answers`) {
        calls.answers.push(request.postDataJSON());
        return ok(next(track));
      }
      const code = path.split(`${base}/placement/${track}/readings/`)[1];
      if (code) {
        calls.readings.push({ code, audio: (request.postData() ?? "").includes('name="audio"') });
        const again = unclear && code === "QP-1" && calls.readings.at(-2)?.code !== "QP-1";
        return ok(again ? open(track, { readAgain: true }) : next(track));
      }
    }
    if (path === `${base}/pet` && request.method() === "PUT") return ok(request.postDataJSON());
    if (path === `${base}/quran-sessions` && request.method() === "POST") {
      return ok({ session });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  // With a pet on this device, her day opens on the Space home.
  if (!pet) return calls;
  await page.addInitScript((child) => {
    localStorage.setItem("tibyan.pets.v1", JSON.stringify({ [child]: "cat" }));
  }, LAYLA);
  return calls;
}

/** Signs the synthetic parent in and opens Layla's world with her PIN. */
async function enterWorld(page: Page) {
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: "Start session" }).click();
  // The dashboard's "Enter child interface" opens Layla's PIN screen.
  await page.getByRole("link", { name: "Enter child interface" }).first().click();
  for (const key of ["1", "2", "3", "4"]) {
    await page.getByRole("button", { name: key, exact: true }).click();
  }
}

/** The steps of the open part, as "2 / 3". */
const atStep = (page: Page, step: number) =>
  expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", String(step));

async function choose(page: Page, choice: string) {
  await page.getByText(choice, { exact: true }).click();
  await page.getByRole("button", { name: "Check answer" }).click();
}

/** Reads what is on the screen, with Chromium's fake microphone. */
async function readAloud(page: Page) {
  await page.getByRole("button", { name: "Let’s read aloud" }).click();
  await expect(page.getByText(/^Recording · 0:0[1-9]$/)).toBeVisible();
  await page.getByRole("button", { name: "Stop" }).click();
}

/** The Arabic part, from its first item to the end. */
async function takeArabic(page: Page) {
  await atStep(page, 1);
  await expect(page.locator(".ap-audio")).toBeVisible();
  await choose(page, "Sun");
  await atStep(page, 2);
  await expect(page.locator(".ap-audio")).toHaveCount(0);
  await choose(page, "Moon");
  await atStep(page, 3);
  await expect(page.getByText("شَمْس")).toHaveAttribute("dir", "rtl");
  await readAloud(page);
}

/** The Quran part to its end, with the AI notice before the child's first recited ayah. */
async function takeQuran(page: Page) {
  await atStep(page, 1);
  await choose(page, "Sun");
  await expect(page.getByRole("dialog")).toContainText("artificial-intelligence model");
  await expect(page.getByRole("button", { name: "Let’s read aloud" })).toHaveCount(0);
  await page.getByRole("button", { name: "I understand" }).click();
  await atStep(page, 2);
  await expect(page.getByText("Test surah · Ayah 1")).toBeVisible();
  await expect(page.getByText("نص تجريبي")).toHaveAttribute("dir", "rtl");
}

/** The level at the end: its name and the XP, never a mark. */
async function leaveLevel(page: Page) {
  await expect(page.getByRole("heading", { name: "Intermediate" })).toBeAttached();
  await expect(page.getByText(/%|\d ?\/ ?\d/)).toHaveCount(0);
  // The count ends 4.8 seconds in, close to the usual 5 seconds of waiting.
  await expect(page.getByText("+10", { exact: true })).toBeVisible({ timeout: 10_000 });
  await page.getByRole("link", { name: "Let’s go to my world" }).click();
}

test.use({
  permissions: ["microphone"],
  launchOptions: {
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
  },
});

test.describe("Placement test first", () => {
  test("a new child takes both parts, then picks a pet, then sees the planets", async ({
    page,
  }) => {
    const calls = await mockFamily(page, { pet: false });
    await enterWorld(page);
    await expect(page).toHaveURL(/\/en\/placement$/, { timeout: 20000 });
    // The planets ride on the dashed ring: both turn around the same point.
    const gap = await page.locator(".cw-orbit").evaluate((orbit) => {
      const ring = orbit.querySelector("circle")!.getBoundingClientRect();
      const centre = orbit.querySelector(".cw-orbit-spin")!.getBoundingClientRect();
      return Math.hypot(ring.x + ring.width / 2 - centre.x, ring.y + ring.height / 2 - centre.y);
    });
    expect(gap).toBeLessThan(1);
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await takeArabic(page);
    // The break, with no level yet. Today's plan waits for the end.
    await expect(
      page.getByRole("heading", { name: "Well done! Now to the Quran planet." }),
    ).toBeVisible();
    await expect(page.getByText("Intermediate")).toHaveCount(0);
    expect(calls.planned).toBe(0);
    await page.getByRole("link", { name: "Let’s go" }).click();
    // The Quran part follows, without the Welcome screen again.
    await takeQuran(page);
    await readAloud(page);
    await leaveLevel(page);

    await expect(page).toHaveURL(/\/en\/pet$/);
    expect(calls.placementStarted).toEqual(["arabic", "quran"]);
    expect(calls.answers).toEqual([
      { code: "AR-1", choice: "a" },
      { code: "AR-2", choice: "b" },
      { code: "QC-1", choice: "a" },
    ]);
    expect(calls.readings).toEqual([
      { code: "AR-3", audio: true },
      { code: "QP-1", audio: true },
    ]);
    await page.getByText("Cat", { exact: true }).click();
    await page.getByRole("main").getByRole("button").click();
    await expect(page).toHaveURL(/\/en\/today$/);

    // Only the first time: the Quran task opens its planet.
    await page.getByRole("button", { name: /Tasks/ }).click();
    await page.getByRole("button", { name: "Start: Quran task" }).click();
    await expect(page).toHaveURL(/\/en\/quran$/);
    expect(calls.placementStarted).toEqual(["arabic", "quran"]);
  });

  test("a child who left goes on from the open item", async ({ page }) => {
    const calls = await mockFamily(page, { resumed: true });
    await enterWorld(page);
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Join the letters" })).toBeVisible();
    await atStep(page, 2);
    await expect(page.getByText("شَ + مْ + س")).toHaveAttribute("dir", "rtl");
    await choose(page, "Moon");
    await atStep(page, 3);
    expect(calls.answers).toEqual([{ code: "AR-2", choice: "b" }]);
  });

  for (const { code, resumed, texts } of FOUR_CHOICES)
    test(`the four choices of ${code} keep to one row, inside the panel`, async ({ page }) => {
      const choices = texts.map((text) => ({ id: text, en: text, ar: text }));
      await mockFamily(page, { resumed, choices });
      await enterWorld(page);
      await page.getByRole("button", { name: "Start", exact: true }).click();
      const tiles = page.locator("fieldset label");
      await expect(tiles).toHaveCount(4);
      for (const [width, height] of [
        [768, 1024],
        [820, 1180],
        [1024, 768],
        [1180, 820],
        [1280, 800],
      ] as const) {
        await page.setViewportSize({ width, height });
        await expect
          .poll(async () => {
            const tops = await tiles.evaluateAll((all) =>
              all.map((tile) => Math.round(tile.getBoundingClientRect().top)),
            );
            const panel = (await page.getByRole("main").boundingBox())!;
            const button = (await page
              .getByRole("button", { name: "Check answer" })
              .boundingBox())!;
            const inside = button.y + button.height <= panel.y + panel.height;
            return { rows: new Set(tops).size, inside };
          })
          .toEqual({ rows: 1, inside: true });
      }
    });

  test("a reading that is not clear is read once more", async ({ page }) => {
    const calls = await mockFamily(page, { unclear: true });
    await enterWorld(page);
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await takeArabic(page);
    await page.getByRole("link", { name: "Let’s go" }).click();
    await takeQuran(page);
    await readAloud(page);
    await expect(page.getByText("Let’s read it one more time.")).toBeVisible();
    await readAloud(page);
    await leaveLevel(page);
    expect(calls.readings.map(({ code }) => code)).toEqual(["AR-3", "QP-1", "QP-1"]);
  });

  test("a child whose microphone is off still gets to the planets", async ({ page }) => {
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error("off"));
    });
    const calls = await mockFamily(page, { resumed: true, levelConfirmed: true });
    await enterWorld(page);
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await choose(page, "Moon");
    await page.getByRole("button", { name: "Let’s read aloud" }).click();
    await expect(page.getByText("The microphone is off. A parent can turn it on.")).toBeVisible();
    await page.getByRole("button", { name: "Go on without the microphone" }).click();
    await leaveLevel(page);
    await expect(page).toHaveURL(/\/en\/today$/);
    expect(calls.readings).toEqual([{ code: "AR-3", audio: false }]);
  });

  test("a placed child goes straight to the planets", async ({ page }) => {
    const calls = await mockFamily(page, { placed: true });
    await enterWorld(page);
    await expect(page).toHaveURL(/\/en\/today$/, { timeout: 20000 });
    await expect(page.getByRole("button", { name: /Tasks/ })).toBeVisible();
    expect(calls.placementStarted).toEqual([]);
  });

  test("a Quran level the teacher confirmed needs the Arabic part only", async ({ page }) => {
    const calls = await mockFamily(page, { levelConfirmed: true });
    await enterWorld(page);
    await expect(page).toHaveURL(/\/en\/placement$/, { timeout: 20000 });
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await takeArabic(page);
    await leaveLevel(page);
    await expect(page).toHaveURL(/\/en\/today$/);
    expect(calls.placementStarted).toEqual(["arabic", "quran"]);
  });
});
