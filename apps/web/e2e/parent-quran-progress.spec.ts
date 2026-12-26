import { test, expect, type Page } from "@playwright/test";
import { toneWav } from "./tone";

// The parent's Quran progress tab (SCR-P05, #173) with synthetic data: the API answers are
// mocked, so a child part of the way through, a child with nothing memorized yet and an error can
// all be shown without a real child. Only surah names, no Quranic text. Calls the test does not
// answer get a 404.

const PARENT = {
  token: "e2e-parent-token",
  user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
  family: { id: "f00000000000000000000001" },
};

const LAYLA = "c00000000000000000000001";

const names = {
  1: { en: "Al-Fatihah", ar: "الفاتحة" },
  108: { en: "Al-Kawthar", ar: "الكوثر" },
  112: { en: "Al-Ikhlas", ar: "الإخلاص" },
  113: { en: "Al-Falaq", ar: "الفلق" },
  114: { en: "An-Nas", ar: "الناس" },
} as const;

type Status = "not_started" | "in_progress" | "memorized";

const AYAT = { 1: 7, 108: 3, 112: 4, 113: 5, 114: 6 } as const;

const surahs = (statuses: Record<keyof typeof names, Status>) =>
  (Object.keys(names) as unknown as (keyof typeof names)[]).map((surah) => ({
    surah: Number(surah),
    name: names[surah],
    status: statuses[surah],
    ayat: AYAT[surah],
    ayatMemorized: { not_started: 0, in_progress: 2, memorized: AYAT[surah] }[statuses[surah]],
  }));

const TEACHER = { id: "t00000000000000000000001", name: "Maryam" };
const HOUR = 60 * 60 * 1000;
// Recorded today and yesterday, from the test's own clock.
const today = new Date().toISOString();
const yesterday = new Date(Date.now() - 24 * HOUR).toISOString();

/** Part of the way: two surahs memorized, on Al-Ikhlas ayah 3, two recordings waiting. */
const ON_THE_WAY = {
  current: { surah: 112, name: names[112], ayah: 3, ayat: 4, ayatMemorized: 2, percent: 50 },
  surahsMemorized: 2,
  reviewer: TEACHER,
  waitingForTeacher: 2,
  waiting: [
    {
      attemptId: "a1",
      surah: 112,
      name: names[112],
      ayah: 4,
      recordedAt: yesterday,
      reason: "ai_unsure",
      status: "waiting",
      hasRecording: true,
    },
    {
      attemptId: "a2",
      surah: 112,
      name: names[112],
      ayah: 3,
      recordedAt: today,
      reason: "not_checked",
      status: "waiting",
      hasRecording: true,
    },
  ],
  surahs: surahs({
    1: "not_started",
    108: "memorized",
    112: "in_progress",
    113: "not_started",
    114: "memorized",
  }),
  reviews: [
    {
      attemptId: "a3",
      surah: 112,
      name: names[112],
      ayah: 2,
      decision: "needs_practice",
      errors: [],
      hasRecording: true,
      voice: null,
      comment: "Clear and confident. Hold the long vowel for two counts.",
      teacher: TEACHER,
      reviewedAt: new Date(Date.now() - 2 * HOUR).toISOString(),
    },
    {
      attemptId: "a4",
      surah: 112,
      name: names[112],
      ayah: 1,
      decision: "correct",
      errors: [],
      comment: null,
      hasRecording: false,
      voice: { available: true },
      teacher: TEACHER,
      reviewedAt: new Date(Date.now() - 30 * HOUR).toISOString(),
    },
  ],
};

/** Started, nothing memorized yet. */
const NOTHING_YET = {
  current: { surah: 108, name: names[108], ayah: 1, ayat: 3, ayatMemorized: 0, percent: 0 },
  surahsMemorized: 0,
  reviewer: null,
  waitingForTeacher: 0,
  surahs: surahs({
    1: "not_started",
    108: "in_progress",
    112: "not_started",
    113: "not_started",
    114: "not_started",
  }),
  reviews: [],
};

type Answer = { status: number; body: unknown };

/** The parent's API: one child (Layla) with consent, and her Quran progress (`progress`). */
async function mockParent(page: Page, progress: Answer | (() => Answer), arabic?: object) {
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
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
    if (path === `/api/v1/children/${LAYLA}/teachers`) {
      return route.fulfill({
        json: {
          status: "success",
          bookingMinutes: 30,
          teachers: [{ ...TEACHER, timeZone: "Asia/Amman", windows: [], taken: [] }],
        },
      });
    }
    if (arabic && path === `/api/v1/children/${LAYLA}/arabic-reviews`) {
      return route.fulfill({ json: { status: "success", ...arabic } });
    }
    if (path === `/api/v1/children/${LAYLA}/quran-progress`) {
      const { status, body } = typeof progress === "function" ? progress() : progress;
      return route.fulfill({ status, json: body });
    }
    if (path.endsWith("/recording-link")) {
      return route.fulfill({
        status: 201,
        json: { status: "success", token: "e2e-link", expiresInSeconds: 300 },
      });
    }
    if (path === "/api/v1/recordings" || path.endsWith("/a4/review-voice")) {
      return route.fulfill({ status: 200, contentType: "audio/wav", body: toneWav() });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
}

const answer = (progress: unknown): Answer => ({
  status: 200,
  body: { status: "success", progress },
});

const START = { en: "Start session", ar: "ابدأ الجلسة" } as const;
const TAB = { en: "Quran progress", ar: "تقدّم القرآن" } as const;

/** Signs the synthetic parent in, then opens the Quran progress tab. */
async function openQuran(page: Page, locale: "en" | "ar" = "en") {
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: START[locale] }).click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/dashboard\\?child=${LAYLA}$`));
  await page.getByRole("link", { name: TAB[locale] }).click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/dashboard/quran\\?child=${LAYLA}$`));
  await expect(page.getByRole("heading", { name: TAB[locale], exact: true })).toBeVisible();
}

test("shows the Arabic words a teacher checks, and what the teacher said", async ({ page }) => {
  await mockParent(page, answer(ON_THE_WAY), {
    waiting: [{ id: "w1", stage: "sentences", text: "القَمَرُ جَميلٌ", recordedAt: today }],
    reviews: [
      {
        id: "r1",
        stage: "words",
        text: "قَمَر",
        decision: "needs_practice",
        comment: "Say the qaf from the back of the mouth.",
        teacherName: "Maryam",
        reviewedAt: yesterday,
      },
    ],
  });
  await openQuran(page);
  const card = page.getByRole("region", { name: "Arabic reading" });
  const rows = card.getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("With teacher");
  await expect(rows.nth(1)).toContainText("Needs practice");
  await expect(rows.nth(1)).toContainText("Say the qaf from the back of the mouth.");
  await card.screenshot({ path: test.info().outputPath("arabic.png") });
});

test("shows where the child is, how practice works, what waits and what is memorized", async ({
  page,
}) => {
  await mockParent(page, answer(ON_THE_WAY));
  await openQuran(page);

  await expect(page.getByRole("link", { name: "Quran progress" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(
    page.getByText("Listen, record, check — your teacher steps in when needed."),
  ).toBeVisible();

  // All the surahs together, not only the one of this week: 11 of their 25 ayahs
  const overall = page.getByRole("region", { name: "Overall progress" });
  await expect(overall.getByText("How much of the surahs Layla has learned so far")).toBeVisible();
  await expect(overall.getByRole("meter")).toHaveAttribute("aria-valuenow", "44");
  await expect(overall.getByText(/memorized$/)).toHaveCount(0);
  await expect(overall.getByText("Surah Al-Ikhlas, Ayah 3")).toBeVisible();
  await expect(overall.getByText("50% of this surah")).toBeVisible();

  const practice = page.getByRole("region", { name: "How practice works" });
  await expect(practice.getByRole("listitem")).toHaveText([
    "Listento the reciter",
    "Recordtheir recitation",
    "AI checkletters and madd",
    "Repeator practise more",
  ]);
  await expect(practice.getByText("If needed: Maryam reviews")).toBeVisible();
  await expect(practice.getByText("then progress updates")).toBeVisible();

  const pending = page.getByRole("region", { name: "Pending review" });
  await expect(pending.getByText("Recordings the AI couldn't confirm")).toBeVisible();
  await expect(pending.getByText("2", { exact: true })).toBeVisible();
  await expect(pending.getByRole("listitem")).toHaveText([
    /Surah Al-Ikhlas, Ayah 4\s*Recorded yesterday\s*AI unsure → sent to the teacher\s*With .*Maryam/,
    /Surah Al-Ikhlas, Ayah 3\s*Recorded today\s*AI check was off → sent to the teacher\s*With .*Maryam/,
  ]);
  await expect(pending.getByRole("button")).toHaveCount(2);

  const teacher = page.getByRole("region", { name: "Teacher reviews" });
  const [written, spoken] = [0, 1].map((row) => teacher.getByRole("listitem").nth(row));
  await expect(written!).toContainText("Surah Al-Ikhlas, Ayah 2");
  await expect(written!).toContainText("2 hours ago");
  await expect(written!).toContainText("Needs practice");
  // Each review shows only what the teacher sent: text here, a voice there.
  await expect(written!).toContainText("Clear and confident. Hold the long vowel for two counts.");
  await expect(written!.getByRole("button")).toHaveAccessibleName("Play the recording of ayah 2");
  await expect(spoken!).toContainText("Well read");
  await expect(spoken!).not.toContainText("Teacher’s note");
  await expect(spoken!.getByRole("button")).toHaveAccessibleName("Play the teacher’s voice note");
  await expect(teacher.getByText(/Reviewed by .*Maryam/)).toHaveCount(2);
  // The parent only reads the reviews
  await expect(teacher.getByRole("button", { name: "Reply" })).toHaveCount(0);

  const memorized = page.getByRole("region", { name: "Memorized surahs" });
  await expect(memorized.getByText("2 surahs Layla knows by heart")).toBeVisible();
  // In the order the child learns them, from the API.
  await expect(memorized.getByRole("listitem")).toHaveText(["Al-Kawthar", "An-Nas"]);
});

test("the parent plays a waiting recording and the teacher's voice, one at a time", async ({
  page,
}) => {
  await mockParent(page, answer(ON_THE_WAY));
  await openQuran(page);

  const pending = page.getByRole("region", { name: "Pending review" });
  await pending.getByRole("button", { name: "Play the recording of ayah 4" }).click();
  const position = pending.getByRole("slider", { name: "Position in the recording" });
  await expect(position).toHaveAttribute("aria-valuetext", /\/ 0:01$/);
  // A second of sound: it ends, and Play comes back
  await expect(pending.getByRole("button", { name: "Play the recording of ayah 4" })).toBeVisible();

  const reviews = page.getByRole("region", { name: "Teacher reviews" });
  await reviews.getByRole("button", { name: "Play the teacher’s voice note" }).click();
  await expect(reviews.getByRole("slider")).toHaveCount(1);
});

test("says so when a recording cannot be played", async ({ page }) => {
  await mockParent(page, answer(ON_THE_WAY));
  await page.route("**/recording-link", (route) =>
    route.fulfill({ status: 404, json: { message: "Recording not found" } }),
  );
  await openQuran(page);
  const pending = page.getByRole("region", { name: "Pending review" });
  await pending.getByRole("button", { name: "Play the recording of ayah 4" }).click();
  await expect(pending.getByRole("alert")).toHaveText(
    "We can’t play this right now. Please try again.",
  );
});

test("a child with nothing memorized yet sees the empty card", async ({ page }) => {
  await mockParent(page, answer(NOTHING_YET));
  await openQuran(page);

  await expect(page.getByText("Surah Al-Kawthar, Ayah 1")).toBeVisible();
  await expect(page.getByText("No recordings are waiting for the teacher.")).toBeVisible();
  const memorized = page.getByRole("region", { name: "Memorized surahs" });
  await expect(memorized.getByText("None yet")).toBeVisible();
  await expect(memorized.getByText("No memorized surahs yet")).toBeVisible();
  await expect(
    memorized.getByText(
      "When Layla’s Quran teacher marks a surah as memorized, it will show up here.",
    ),
  ).toBeVisible();
  await expect(memorized.getByRole("listitem")).toHaveCount(0);

  // The reviews card shows before any review, so the parent knows what it is for.
  const teacher = page.getByRole("region", { name: "Teacher reviews" });
  await expect(teacher.getByText("No review yet")).toBeVisible();
  await expect(
    teacher.getByText("When the teacher reviews a recording, what they say about it shows here."),
  ).toBeVisible();
});

test("a child who has not started sees the Not started card alone", async ({ page }) => {
  await mockParent(page, answer({ ...NOTHING_YET, current: null }));
  await openQuran(page);

  await expect(
    page.getByRole("heading", { name: "Your child has not started the Quran journey yet." }),
  ).toBeVisible();
  await expect(page.getByText("Every journey begins with one ayah.")).toBeVisible();
  await expect(page.getByRole("region", { name: "How practice works" })).toHaveCount(0);
  await expect(page.getByRole("meter")).toHaveCount(0);
});

test("a failed load can be tried again", async ({ page }) => {
  // The API fails until the parent tries again (the page may ask more than once on load).
  let failing = true;
  await mockParent(page, () =>
    failing ? { status: 500, body: { message: "Server error" } } : answer(ON_THE_WAY),
  );
  await openQuran(page);

  await expect(page.getByRole("alert")).toContainText("We could not load the Quran progress.");
  failing = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("region", { name: "Overall progress" })).toBeVisible();
});

test("reads right to left in Arabic, with the child's gender", async ({ page }) => {
  await mockParent(page, answer(ON_THE_WAY));
  await openQuran(page, "ar");

  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  const overall = page.getByRole("region", { name: "التقدّم العام" });
  await expect(overall.getByText("سورة الإخلاص، الآية 3")).toBeVisible();
  await expect(overall.getByText("كم تعلّمت Layla من السور حتى الآن")).toBeVisible();
  await expect(page.getByText("عند الحاجة: تراجع Maryam")).toBeVisible();
  const pending = page.getByRole("region", { name: "بانتظار المراجعة" });
  await expect(pending.getByText("سُجّلت أمس")).toBeVisible();
  await expect(pending.getByText(/لدى .*Maryam/)).toHaveCount(2);
  const memorized = page.getByRole("region", { name: "السور المحفوظة" });
  await expect(memorized.getByText("سورتان تحفظهما Layla")).toBeVisible();
  await expect(memorized.getByRole("listitem")).toHaveText(["الكوثر", "الناس"]);
});
