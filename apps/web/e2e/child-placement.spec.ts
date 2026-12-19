import { test, expect, type Page } from "@playwright/test";

// The placement tests come first, before the pet and the planets, and only the first time. Synthetic data: the API answers are mocked, and the ayah's text
// is a placeholder, not Quranic text. Calls the test does not answer get a 404.

const LAYLA = "c00000000000000000000001";

type Options = { placed?: boolean; levelConfirmed?: boolean; pet?: boolean; resumed?: boolean };

const CHOICES = [
  { id: "a", en: "Sun", ar: "شمس" },
  { id: "b", en: "Moon", ar: "قمر" },
];

/** Layla's family, with a Quran task today and the placement state given. */
async function mockFamily(
  page: Page,
  { placed = false, levelConfirmed = false, pet = true, resumed = false }: Options = {},
) {
  const calls = { placementStarted: [] as string[], planned: 0, saved: [] as unknown[] };
  const done = { quran: placed, arabic: placed };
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
        tracks: (["quran", "arabic"] as const).map((track) =>
          done[track]
            ? { track, status: "completed", id: track, score: 50, level: 2 }
            : { track, status: "not_started" },
        ),
      });
    }
    if (path === `${base}/placement` && request.method() === "POST") {
      const { track, answer } = request.postDataJSON() as {
        track: "quran" | "arabic";
        answer?: object;
      };
      if (answer) {
        calls.saved.push(answer);
        return ok({ placement: { id: track, track, questions: [], savedAnswers: [answer] } });
      }
      calls.placementStarted.push(track);
      if (levelConfirmed && track === "quran") {
        const message = "Quran level changes require teacher confirmation";
        return route.fulfill({ status: 409, json: { message } });
      }
      const prompt = { en: "Pick a word", ar: "اختر كلمة" };
      return ok({
        placement: {
          id: track,
          track,
          ...(resumed && track === "quran" ? { savedAnswers: [{ code: "q0", choice: "b" }] } : {}),
          questions: [
            ...(resumed
              ? [
                  { code: "q0", prompt: { en: "Before", ar: "قبل" }, choices: CHOICES },
                  {
                    code: "q2",
                    prompt: { en: "Listen. What comes next?", ar: "استمع. ما الكلمة التالية؟" },
                    passage: { en: "One, two ...", ar: "واحد، اثنان ..." },
                    audioUrl: "https://audio.example.com/q2.mp3",
                    choices: CHOICES,
                  },
                ]
              : []),
            {
              code: "q1",
              prompt,
              choices: [
                { id: "a", en: "Sun", ar: "شمس" },
                { id: "b", en: "Moon", ar: "قمر" },
              ],
            },
          ],
        },
      });
    }
    for (const track of ["quran", "arabic"] as const) {
      if (path !== `${base}/placement/${track}/answers`) continue;
      done[track] = true;
      return ok({
        placement: { track, score: 100, level: 2, right: 1, total: 1 },
        reward: { xp: 10 },
      });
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

/** Answers the open test's one question, then leaves its level screen. */
async function takeTest(page: Page) {
  // The open question counts in the bar, as in the design.
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
  await page.getByText("Sun", { exact: true }).click();
  await page.getByRole("button", { name: "Check answer" }).click();
  // The XP the API gave for the test, counted up to the full number.
  await expect(page.getByText("+10 XP")).toBeAttached();
  // The count ends 4.8 seconds in, close to the usual 5 seconds of waiting.
  await expect(page.getByText("+10", { exact: true })).toBeVisible({ timeout: 10_000 });
  await page.getByRole("link", { name: "Let’s go to my world" }).click();
}

test.describe("Placement tests first", () => {
  test("a new child takes the tests, then picks a pet, then sees the planets", async ({ page }) => {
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
    await takeTest(page);
    // The Arabic test follows, without the Welcome screen again. Today's plan waits for both levels.
    await expect(page.getByText("Sun", { exact: true })).toBeVisible();
    expect(calls.planned).toBe(0);
    await takeTest(page);

    await expect(page).toHaveURL(/\/en\/pet$/);
    expect(calls.placementStarted).toEqual(["quran", "arabic"]);
    await page.getByText("Cat", { exact: true }).click();
    await page.getByRole("main").getByRole("button").click();
    await expect(page).toHaveURL(/\/en\/today$/);

    // Only the first time: the Quran task opens its planet.
    await page.getByRole("button", { name: /Tasks/ }).click();
    await page.getByRole("button", { name: "Start: Quran task" }).click();
    await expect(page).toHaveURL(/\/en\/quran$/);
    expect(calls.placementStarted).toEqual(["quran", "arabic"]);
  });

  test("a child who left goes on from the first open question", async ({ page }) => {
    const calls = await mockFamily(page, { resumed: true });
    await enterWorld(page);
    await page.getByRole("button", { name: "Start", exact: true }).click();
    // The second question of three, with its text and its sound.
    await expect(page.getByRole("heading", { name: "Listen. What comes next?" })).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
    await expect(page.getByText("One, two ...")).toBeVisible();
    await expect(page.locator(".ap-audio")).toBeVisible();

    await page.getByText("Moon", { exact: true }).click();
    await page.getByRole("button", { name: "Check answer" }).click();
    await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "3");
    await expect(page.locator(".ap-audio")).toHaveCount(0);
    expect(calls.saved).toEqual([{ assessmentId: "quran", code: "q2", choice: "b" }]);
    await page.getByText("Sun", { exact: true }).click();
    const sent = page.waitForRequest((request) => request.url().endsWith("/quran/answers"));
    await page.getByRole("button", { name: "Check answer" }).click();
    expect((await sent).postDataJSON()).toEqual({
      answers: [
        { code: "q0", choice: "b" },
        { code: "q2", choice: "b" },
        { code: "q1", choice: "a" },
      ],
    });
  });

  test("a placed child goes straight to the planets", async ({ page }) => {
    const calls = await mockFamily(page, { placed: true });
    await enterWorld(page);
    await expect(page).toHaveURL(/\/en\/today$/, { timeout: 20000 });
    await expect(page.getByRole("button", { name: /Tasks/ })).toBeVisible();
    expect(calls.placementStarted).toEqual([]);
  });

  test("a Quran level the teacher confirmed needs the Arabic test only", async ({ page }) => {
    const calls = await mockFamily(page, { levelConfirmed: true });
    await enterWorld(page);
    await expect(page).toHaveURL(/\/en\/placement$/, { timeout: 20000 });
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await takeTest(page);
    await expect(page).toHaveURL(/\/en\/today$/);
    expect(calls.placementStarted).toEqual(["quran", "arabic"]);
  });
});
