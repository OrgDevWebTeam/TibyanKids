import { test, expect, type Page } from "./test";
import { fitsPhones } from "./phone-fit";

// The Quran planet with synthetic data: the API answers are mocked, and the reference recitation is
// a silent sound made here (the real recordings are never in the repository). Checks that Listen and
// Record wait while the pet speaks, that the recitation then plays by itself with the word being said
// lit up, and that the pet names each word the checker marked, which then plays by itself, and
// again when tapped. The microphone is Chromium's fake one.

const PARENT = {
  token: "e2e-parent-token",
  user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
  family: { id: "f00000000000000000000001" },
};

const LAYLA = "c00000000000000000000001";
const SESSION_ID = "q00000000000000000000001";

const CHILD = {
  id: LAYLA,
  name: "Layla",
  gender: "female",
  dateOfBirth: "2019-05-01T00:00:00.000Z",
  ageBand: "6-8",
  status: "active",
  hasPin: true,
  quranLevel: 0,
};

// Al-Ikhlas 1: four words, each said for 0.7 s of a 3 s recitation.
const TEXT = "قُلْ هُوَ ٱللَّهُ أَحَدٌ";
const WORDS = TEXT.split(" ").map((text, index) => ({
  position: index + 1,
  text,
  startMs: index * 700,
  endMs: (index + 1) * 700,
}));
const AYAH = { surah: 112, ayah: 1, surahNameAr: "الإخلاص", surahNameEn: "Al-Ikhlas", text: TEXT };
const AUDIO_PATH = "/api/v1/quran/ayat/112/1/audio";

const SESSION = {
  id: SESSION_ID,
  surah: 112,
  ayatInSurah: 4,
  status: "active",
  currentAyah: 1,
  forTeacher: [],
  tries: [],
};

/** How long the pet may talk before the recitation plays, when its clips are in the app. */
const PET_TALKS = 20000;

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

/**
 * The family's API: Layla, her running session of Al-Ikhlas, and a checker that marks words 2 and 4
 * every time, or with `unsure`, is never sure, or with `unclear`, cannot hear any recording. Like the
 * API, the session moves on after the third wrong, unsure or unclear try and sends the ayah to the
 * teacher. With `finishes`, the first recording is right and completes the surah.
 */
async function mockFamily(
  page: Page,
  {
    unclear = false,
    unsure = false,
    suspects = false,
    qalqala = false,
    ghunna = false,
    madd = false,
    finishes = false,
    haraka = false,
    planDone = false,
    teacherReview = true,
    time = { limitMinutes: 30, usedSeconds: 0 } as {
      limitMinutes: number | null;
      usedSeconds: number;
    },
  } = {},
) {
  const decision = unsure || suspects ? "uncertain" : "error";
  // The advanced level (policy v2): a sure missing qalqala on word 3. With `suspects`, the checker
  // is not sure, but fairly sure of word 2 and sure of a haraka on word 3 (policy v4).
  // A missing ghunna on word 2 stops the advanced level like the qalqala (2026-12-20).
  const findings = qalqala
    ? [{ code: "ERR_TAJ_QALQALA_OMIT", wordIndex: 3, confidence: 0.97 }]
    : ghunna
      ? [{ category: "tajweed", code: "ERR_TAJ_GHONNA_OMIT", wordIndex: 2, confidence: 0.8 }]
      : suspects
        ? [
            {
              category: "memorization",
              code: "ERR_MEM_SUBSTITUTION",
              wordIndex: 2,
              confidence: 0.9,
            },
            { category: "pronunciation", code: "ERR_PRON_HARAKA", wordIndex: 3, confidence: 0.99 },
            {
              category: "memorization",
              code: "ERR_MEM_SUBSTITUTION",
              wordIndex: 4,
              confidence: 0.6,
            },
          ]
        : [
            { code: "word_wrong", wordIndex: 4, confidence: 0.9 },
            { code: "word_wrong", wordIndex: 2, confidence: 0.9 },
          ];
  const audio = silentWav(3);
  let wrongTries = 0;
  const unclearTries: { ayah: number }[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const ok = (body: object) => route.fulfill({ json: { status: "success", ...body } });
    if (path === "/api/v1/auth/login") return ok(PARENT);
    if (path === "/api/v1/children") return ok({ children: [CHILD] });
    if (path === `/api/v1/children/${LAYLA}`) return ok({ child: CHILD });
    if (path === `/api/v1/consents/${LAYLA}`) {
      return ok({ consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }] });
    }
    if (path === `/api/v1/children/${LAYLA}/pin/verify`) return ok({ ok: true });
    if (path === `/api/v1/children/${LAYLA}/placement`) return ok({ tracks: [] });
    if (path === `/api/v1/children/${LAYLA}/today`) {
      // With `planDone`, today's ayah is a mission, but every lesson of the plan is done
      const items = planDone
        ? [
            {
              kind: "ayah",
              reasonRule: "continue_quran",
              surah: 112,
              ayah: 1,
              text: AYAH.text,
              done: false,
            },
          ]
        : [];
      return ok({ plan: { date: "2026-12-15", timeZone: "Asia/Amman", items } });
    }
    if (path === `/api/v1/children/${LAYLA}/quran-sessions/current`)
      return ok({ session: planDone ? null : SESSION });
    // Read again on each answer, so a test can change it as an admin does
    if (path === `/api/v1/children/${LAYLA}/planet-time/quran`) {
      const { limitMinutes, usedSeconds } = time;
      return ok({ ...time, over: limitMinutes !== null && usedSeconds >= limitMinutes * 60 });
    }
    // Every lesson of the plan is done, so no session opens
    if (path === `/api/v1/children/${LAYLA}/quran-sessions` && planDone) {
      return route.fulfill({
        status: 409,
        json: { status: "fail", error: "plan_done", message: "Every lesson of the plan is done" },
      });
    }
    if (path === "/api/v1/quran/ayat") return ok({ ayat: [AYAH] });
    if (path === "/api/v1/quran/ayat/112/1") {
      return ok({ ayah: { ...AYAH, words: WORDS, audioUrl: AUDIO_PATH } });
    }
    // The recitation, and the pet's welcome with Layla's name
    if (path === AUDIO_PATH || path === `/api/v1/children/${LAYLA}/name-clip`) {
      return route.fulfill({ body: audio, headers: { "Content-Type": "audio/wav" } });
    }
    if (path === `/api/v1/children/${LAYLA}/recitation-attempts` && unclear) {
      // The session counts it only when the upload names it
      if (!route.request().postData()?.includes(SESSION_ID)) {
        return ok({ status: "record_again", reason: "too_quiet" });
      }
      unclearTries.push({ ayah: 1 });
      const counted = { ...SESSION, unclearTries: [...unclearTries] };
      const session =
        unclearTries.length < 3 ? counted : { ...counted, currentAyah: 2, forTeacher: [1] };
      return route.fulfill({ json: { status: "record_again", reason: "too_quiet", session } });
    }
    if (path === `/api/v1/children/${LAYLA}/recitation-attempts`) {
      return route.fulfill({
        status: 201,
        json: {
          status: "success",
          attempt: {
            _id: "a00000000000000000000001",
            // With `madd`, a short madd on word 3: the ayah is right, with a hint
            result: finishes
              ? {
                  decision: "accepted",
                  findings: madd
                    ? [
                        {
                          category: "tajweed",
                          code: "ERR_TAJ_MADD_SHORT",
                          wordIndex: 3,
                          confidence: 0.97,
                          messageKey: "FEEDBACK_MADD_REMINDER",
                        },
                      ]
                    : [],
                }
              : haraka
                ? {
                    decision: "error",
                    findings: [
                      {
                        category: "pronunciation",
                        code: "ERR_PRON_HARAKA",
                        wordIndex: 3,
                        confidence: 0.99,
                        messageKey: "FEEDBACK_CHECK_HARAKA",
                      },
                    ],
                  }
                : { decision, findings },
          },
        },
      });
    }
    if (path === `/api/v1/children/${LAYLA}/quran-sessions/${SESSION_ID}/attempts`) {
      if (finishes) {
        const tries = [{ ayah: 1, decision: "accepted" }];
        return ok({
          session: { ...SESSION, status: "completed", tries },
          ayahReward: { xp: 10 },
          reward: { xp: 20 },
        });
      }
      wrongTries += 1;
      const tries = Array.from({ length: wrongTries }, () => ({
        ayah: 1,
        decision,
        aiFailed: false,
      }));
      return ok({
        session:
          wrongTries < 3
            ? { ...SESSION, teacherReview, tries }
            : { ...SESSION, teacherReview, tries, currentAyah: 2, forTeacher: [1] },
      });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
}

/** Layla's pet is the cat on this device; with `noticeSeen`, she has read the AI notice here. */
async function prepareDevice(page: Page, noticeSeen = false) {
  await page.addInitScript(
    ([child, seen]) => {
      if (sessionStorage.getItem("e2e-prepared")) return;
      sessionStorage.setItem("e2e-prepared", "1");
      localStorage.setItem("tibyan.pets.v1", JSON.stringify({ [child]: "cat" }));
      if (seen) localStorage.setItem("tibyan.quran.noticeSeen", JSON.stringify([child]));
    },
    [LAYLA, noticeSeen] as const,
  );
}

/** Signs the synthetic parent in, opens Layla's world with her PIN, then her Quran session. */
async function openQuranPlanet(page: Page) {
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: "Start session" }).click();
  await page
    .getByRole("link", { name: /Enter child interface/ })
    .first()
    .click();
  for (const key of ["1", "2", "3", "4"]) {
    await page.getByRole("button", { name: key, exact: true }).click();
  }
  await expect(page).toHaveURL(/\/en\/today$/, { timeout: 20000 });
  await page.goto("/en/quran");
}

test.use({
  permissions: ["microphone"],
  launchOptions: {
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
  },
});

test.describe("Quran planet", () => {
  test("lights the word being said, and plays the words to practise", async ({ page }) => {
    // With the pet's clips in the app, it talks between the steps.
    test.slow();
    await mockFamily(page);
    await prepareDevice(page);
    await openQuranPlanet(page);

    // The pet welcomes Layla by her name first
    await expect(page.getByText("Welcome, Layla!", { exact: true })).toBeVisible();
    // The notice is in the page's language only
    const notice = page.getByRole("dialog");
    await expect(notice).toContainText("This Quranic Teacher is an artificial-intelligence model");
    await expect(notice).not.toContainText("هذا المعلّم القرآني");
    // It is a card in the cockpit's window: the child can still go Home, but not listen or record
    await expect(page.locator(".mp-window").getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("button", { name: "Record the Ayah" })).toBeDisabled();
    await page.getByRole("button", { name: "Home", exact: true }).click();
    await page.getByRole("button", { name: "Stay here" }).click();
    await page.getByRole("button", { name: "I understand" }).click();
    await expect(page.getByText("Recitation: Sheikh Mahmoud Khalil Al-Husary")).toBeVisible();

    // The recitation plays by itself: the words light up one after the other, then the child's
    // turn comes. With the pet's clips in the app, its lines come first.
    const lit = page.locator(".qp-ayah .is-lit");
    await expect(lit).toHaveText(WORDS[0].text, { timeout: PET_TALKS });
    await expect(lit).toHaveText(WORDS[2].text, { timeout: 5000 });
    await expect(page.getByText("Your turn!", { exact: true })).toBeVisible({
      timeout: 5000,
    });
    await expect(lit).toHaveCount(0);

    // A recording the checker marks: the pet names words 2 and 4, and each plays by itself.
    await page.getByRole("button", { name: "Record the Ayah" }).click();
    await expect(page.getByText("I’m listening… recite at your own pace")).toBeVisible();
    await page.getByRole("button", { name: "Stop" }).click();
    await expect(page.getByText("Almost there!", { exact: true })).toBeVisible();
    await expect(
      page.getByText(
        "The second word needs practice. The fourth word needs practice. " +
          "Now tap the microphone and try again.",
        { exact: true },
      ),
    ).toBeVisible();
    const second = page.getByRole("button", { name: `Hear the word ${WORDS[1].text}` });
    const fourth = page.getByRole("button", { name: `Hear the word ${WORDS[3].text}` });
    await expect(second).toHaveClass(/is-lit/, { timeout: PET_TALKS });
    await expect(fourth).toHaveClass(/is-lit/, { timeout: PET_TALKS });
    // Each stops at the word's end.
    await expect(page.locator(".qp-ayah.is-playing")).toHaveCount(0, { timeout: 5000 });

    // A tap plays a word again.
    await second.click();
    await expect(second).toHaveClass(/is-lit/);
    await expect(second).not.toHaveClass(/is-lit/, { timeout: 5000 });
  });

  for (const { locale, title } of [
    { locale: "en", title: "A note before you start" },
    { locale: "ar", title: "تنبيه قبل البدء" },
  ])
    test(`the AI notice fits a phone (${locale})`, async ({ page }) => {
      await mockFamily(page);
      await prepareDevice(page);
      await openQuranPlanet(page);
      await page.goto(`/${locale}/quran`);
      const notice = page.getByRole("dialog", { name: title });
      await fitsPhones(page, notice, notice.getByRole("button"));
    });

  test("keeps Listen and Record off while the pet speaks, then plays the ayah", async ({
    page,
  }) => {
    await mockFamily(page);
    await prepareDevice(page, true);
    await openQuranPlanet(page);

    // The welcome with Layla's name is a 3 s clip here: the buttons wait for it.
    await expect(page.getByText("Welcome, Layla!", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Listen to the Ayah" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Record the Ayah" })).toBeDisabled();

    // Then the recitation plays by itself, and Record unlocks once it is over.
    await expect(page.locator(".qp-ayah .is-lit")).toHaveText(WORDS[0].text, {
      timeout: PET_TALKS,
    });
    await expect(page.getByText("Your turn!", { exact: true })).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole("button", { name: "Record the Ayah" })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Listen to the Ayah" })).toBeEnabled();
  });

  test("moves on after the third wrong try, and tells the child the teacher will help", async ({
    page,
  }) => {
    test.slow();
    await mockFamily(page);
    await prepareDevice(page);
    await openQuranPlanet(page);
    await page.getByRole("button", { name: "I understand" }).click();
    // The welcome ends, then the recitation plays by itself.
    await expect(page.getByText("Your turn!", { exact: true })).toBeVisible({
      timeout: PET_TALKS,
    });

    // Record waits while the pet names the words and they play.
    for (const lastTry of [false, true]) {
      await page.getByRole("button", { name: "Record the Ayah" }).click();
      await page.getByRole("button", { name: "Stop" }).click();
      await expect(page.getByText("Almost there!", { exact: true })).toBeVisible();
      await expect(page.getByText("You have one more try!")).toHaveCount(lastTry ? 1 : 0);
      await expect(page.getByRole("button", { name: "Next ayah" })).toHaveCount(0);
    }
    await page.getByRole("button", { name: "Record the Ayah" }).click();
    await page.getByRole("button", { name: "Stop" }).click();
    // The pet's last word on the ayah: it is not right yet
    await expect(page.getByText("This ayah isn't right yet.", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Your teacher will help us with it. Let's move on: tap “Next ayah”."),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Next ayah" })).toBeVisible();
    await expect(page.locator(".qp-practise")).toHaveCount(0);
  });

  test("promises no teacher after the third wrong try on a plan without teacher review", async ({
    page,
  }) => {
    test.slow();
    await mockFamily(page, { teacherReview: false });
    await prepareDevice(page, true);
    await openQuranPlanet(page);
    await expect(page.getByText("Your turn!", { exact: true })).toBeVisible({
      timeout: PET_TALKS,
    });
    for (let tries = 0; tries < 3; tries += 1) {
      await page.getByRole("button", { name: "Record the Ayah" }).click();
      await page.getByRole("button", { name: "Stop" }).click();
    }
    await expect(page.getByText("This ayah isn't right yet.", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Keep practising it! Let's move on: tap “Next ayah”."),
    ).toBeVisible();
    await expect(page.getByText(/teacher will/i)).toHaveCount(0);
  });
});

test("asks for the ayah again when the checker is not sure, without marking any word", async ({
  page,
}) => {
  test.slow();
  await mockFamily(page, { unsure: true });
  await prepareDevice(page, true);
  await openQuranPlanet(page);
  await expect(page.getByText("Your turn!", { exact: true })).toBeVisible({ timeout: PET_TALKS });

  for (const lastTry of [false, true]) {
    await page.getByRole("button", { name: "Record the Ayah" }).click();
    await page.getByRole("button", { name: "Stop" }).click();
    await expect(page.getByText("Let's read it once more!", { exact: true })).toBeVisible();
    await expect(page.getByText("You have one more try!")).toHaveCount(lastTry ? 1 : 0);
    // Unsure findings are not shown to the child as mistakes
    await expect(page.locator(".qp-practise")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Next ayah" })).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Record the Ayah" }).click();
  await page.getByRole("button", { name: "Stop" }).click();
  // The pet's last word on the ayah: it is not sure, and the teacher will check
  await expect(page.getByText("I'm not sure about this ayah.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next ayah" })).toBeVisible();
});

test("on an unsure try, colours and plays every word the checker suspects", async ({ page }) => {
  test.slow();
  await mockFamily(page, { suspects: true });
  await prepareDevice(page, true);
  await openQuranPlanet(page);
  await expect(page.getByText("Your turn!", { exact: true })).toBeVisible({ timeout: PET_TALKS });

  await page.getByRole("button", { name: "Record the Ayah" }).click();
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(
    page.getByText("I'm not sure about the coloured words.", { exact: true }),
  ).toBeVisible();
  // The word it is fairly sure of (0.9) and the sure haraka, not the other word (0.6)
  await expect(page.locator(".qp-practise")).toHaveText([WORDS[1].text, WORDS[2].text]);
  await expect(page.getByRole("button", { name: "Next ayah" })).toHaveCount(0);
});

test("a haraka not read right is a mistake: its word is coloured and read again", async ({
  page,
}) => {
  test.slow();
  await mockFamily(page, { haraka: true });
  await prepareDevice(page, true);
  await openQuranPlanet(page);
  await expect(page.getByText("Your turn!", { exact: true })).toBeVisible({ timeout: PET_TALKS });

  await page.getByRole("button", { name: "Record the Ayah" }).click();
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.locator(".qp-practise")).toHaveText([WORDS[2].text]);
  await expect(page.getByText(/look closely at the harakat of the coloured word/)).toBeVisible({
    timeout: PET_TALKS,
  });
  await expect(page.getByRole("button", { name: "Next ayah" })).toHaveCount(0);
});

test("reminds the child of the qalqala on the word that missed it", async ({ page }) => {
  test.slow();
  await mockFamily(page, { qalqala: true });
  await prepareDevice(page, true);
  await openQuranPlanet(page);
  await expect(page.getByText("Your turn!", { exact: true })).toBeVisible({ timeout: PET_TALKS });

  await page.getByRole("button", { name: "Record the Ayah" }).click();
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByText("Almost there!", { exact: true })).toBeVisible();
  await expect(page.getByText(/little bounce, called qalqala/)).toBeVisible();
  await expect(page.locator(".qp-practise")).toHaveCount(1);
});

test("reminds the child of the ghunna on the word that missed it", async ({ page }) => {
  test.slow();
  await mockFamily(page, { ghunna: true });
  await prepareDevice(page, true);
  await openQuranPlanet(page);
  await expect(page.getByText("Your turn!", { exact: true })).toBeVisible({ timeout: PET_TALKS });

  await page.getByRole("button", { name: "Record the Ayah" }).click();
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByText("Almost there!", { exact: true })).toBeVisible();
  await expect(
    page.getByText(/soft sound from the nose on the colored letter, called ghunna/),
  ).toBeVisible();
  await expect(page.locator(".qp-practise")).toHaveCount(1);
});

test("a short madd on a right ayah is a hint: its word is coloured, and the ayah counts", async ({
  page,
}) => {
  test.slow();
  await mockFamily(page, { finishes: true, madd: true });
  await prepareDevice(page, true);
  await openQuranPlanet(page);
  await expect(page.getByText("Your turn!", { exact: true })).toBeVisible({ timeout: PET_TALKS });

  await page.getByRole("button", { name: "Record the Ayah" }).click();
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByText("+10 XP", { exact: true })).toBeVisible();
  await expect(page.getByText(/stretch the colored letter a little longer/)).toBeVisible();
  await expect(page.locator(".qp-practise")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Next ayah" })).toBeVisible();
});

test("celebrates the finished surah with the light trails and its XP", async ({ page }) => {
  test.slow();
  await mockFamily(page, { finishes: true });
  await prepareDevice(page, true);
  await openQuranPlanet(page);
  await expect(page.getByText("Your turn!", { exact: true })).toBeVisible({ timeout: PET_TALKS });
  await page.getByRole("button", { name: "Record the Ayah" }).click();
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.locator(".qp-star")).toHaveCount(3);
  await expect(page.getByText("+10 XP", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next ayah" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Lesson complete!" })).toBeVisible();
  await expect(page.locator(".cw-reveal-trail")).toHaveCount(8);
  // How the session went: its one ayah was read right
  await expect(page.locator(".mp-cel-summary")).toHaveText("Correct ayat: 1 of 1");
  await expect(page.getByRole("button", { name: "Go to the next planet" })).toBeHidden();
  await expect(page.getByText("+20", { exact: true })).toBeVisible({ timeout: 10000 });
  await expect(page.getByRole("button", { name: "Go to the next planet" })).toBeVisible();
  // One lesson a day: nothing goes on to another session
  await expect(page.getByRole("button", { name: "Continue" })).toHaveCount(0);
});

test("says that every lesson of the plan is done", async ({ page }) => {
  await mockFamily(page, { planDone: true });
  await prepareDevice(page, true);
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: "Start session" }).click();
  await page
    .getByRole("link", { name: /Enter child interface/ })
    .first()
    .click();
  for (const key of ["1", "2", "3", "4"]) {
    await page.getByRole("button", { name: key, exact: true }).click();
  }
  await expect(page).toHaveURL(/\/en\/today$/, { timeout: 20000 });

  await page.getByRole("button", { name: /^Tasks/ }).click();
  await page.getByRole("button", { name: /^Start: / }).click();
  await expect(page).toHaveURL(/\/en\/quran$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "You finished every lesson!" }),
  ).toBeVisible();
  await expect(
    page.getByText("You read every lesson of your level. Well done!").first(),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Record the Ayah" })).toHaveCount(0);
});

test("moves on after the third unclear recording, and says before it that it is the last", async ({
  page,
}) => {
  test.slow();
  await mockFamily(page, { unclear: true });
  await prepareDevice(page, true);
  await openQuranPlanet(page);
  await expect(page.getByText("Your turn!", { exact: true })).toBeVisible({ timeout: PET_TALKS });

  for (const lastTry of [false, true]) {
    await page.getByRole("button", { name: "Record the Ayah" }).click();
    await page.getByRole("button", { name: "Stop" }).click();
    await expect(page.getByText("We couldn't hear a clear voice.", { exact: true })).toBeVisible();
    await expect(page.getByText("You have one more try!")).toHaveCount(lastTry ? 1 : 0);
  }
  await page.getByRole("button", { name: "Record the Ayah" }).click();
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByText("That's okay!", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next ayah" })).toBeVisible();
});

test("says that one minute is left after the welcome, when the session is reopened that late", async ({
  page,
}) => {
  await mockFamily(page, { time: { limitMinutes: 30, usedSeconds: 30 * 60 - 50 } });
  await prepareDevice(page, true);
  await openQuranPlanet(page);
  await expect(page.getByText("Welcome, Layla!", { exact: true })).toBeVisible();
  await expect(page.getByText("One minute left.", { exact: true })).toBeVisible({
    timeout: PET_TALKS,
  });
});

test("the clock is the plan's time on this planet, and follows an admin's change", async ({
  page,
}) => {
  const time: { limitMinutes: number | null; usedSeconds: number } = {
    limitMinutes: 30,
    usedSeconds: 0,
  };
  await mockFamily(page, { time });
  await prepareDevice(page, true);
  await openQuranPlanet(page);
  const clock = page.locator(".mp-clock");
  await expect(clock).toContainText(/30:00|29:5\d/);
  // Back on the tab asks again, as every 20 seconds does
  const askAgain = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  time.limitMinutes = 45;
  await askAgain();
  await expect(clock).toContainText(/45:00|44:5\d/);
  time.limitMinutes = null;
  await askAgain();
  await expect(clock).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Record the Ayah" })).toBeVisible();
  // Less than was used already: the time is up
  Object.assign(time, { limitMinutes: 10, usedSeconds: 600 });
  await askAgain();
  await expect(page.getByRole("button", { name: "Record the Ayah" })).toHaveCount(0);
});

test("keeps the clock over the window, with the notice and the sound in its two corners", async ({
  page,
}) => {
  await mockFamily(page);
  await prepareDevice(page);
  await openQuranPlanet(page);
  const middle = page.viewportSize()!.width / 2;
  for (const locale of ["en", "ar"]) {
    if (locale === "ar") await page.goto("/ar/quran");
    const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
    await expect(page.locator(".mp-clock")).toBeVisible();
    const [clock, frame] = [await box(".mp-clock"), await box(".mp-window")];
    const [notice, sound] = [await box(".qp-info >> nth=0"), await box(".qp-info >> nth=1")];
    expect(clock.y).toBeLessThan(frame.y);
    // The pet's welcome stays by the pet, also beside the first notice
    await expect(page.getByRole("dialog")).toBeVisible();
    expect((await box(".qp-say")).y).toBeGreaterThan(frame.y + frame.height / 2);
    // Arabic mirrors the cockpit
    const start = (x: number) => (locale === "ar" ? x > middle : x < middle);
    expect([clock, notice, sound].map(({ x }) => start(x))).toEqual([true, true, false]);
    for (const button of [notice, sound]) {
      expect(button.y).toBeGreaterThan(frame.y);
      expect(button.x).toBeGreaterThan(frame.x);
      expect(button.x + button.width).toBeLessThan(frame.x + frame.width);
    }
  }
});

/** Like a browser that blocks sound until the first tap on the page. */
async function blockSoundBeforeATap(page: Page) {
  await page.addInitScript(() => {
    let tapped = false;
    window.addEventListener("pointerdown", () => (tapped = true), { capture: true });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (tapped) return play.call(this);
      return Promise.reject(new DOMException("No tap yet", "NotAllowedError"));
    };
  });
}

test("asks the child to tap Listen when the browser blocks sound before a tap", async ({
  page,
}) => {
  await mockFamily(page);
  await prepareDevice(page, true);
  await openQuranPlanet(page);
  await blockSoundBeforeATap(page);
  await page.reload();

  await expect(page.getByText("Tap the listen button.", { exact: true })).toBeVisible();
  await expect(page.locator(".qp-ayah .is-lit")).toHaveCount(0);
  await page.getByRole("button", { name: "Listen to the Ayah" }).click();
  await expect(page.locator(".qp-ayah .is-lit")).toHaveText(WORDS[0].text);
});
