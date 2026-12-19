import { test, expect, type Page } from "@playwright/test";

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

const surahs = (statuses: Record<keyof typeof names, Status>) =>
  (Object.keys(names) as unknown as (keyof typeof names)[]).map((surah) => ({
    surah: Number(surah),
    name: names[surah],
    status: statuses[surah],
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
    },
    {
      attemptId: "a2",
      surah: 112,
      name: names[112],
      ayah: 3,
      recordedAt: today,
      reason: "not_checked",
      status: "waiting",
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
      surah: 112,
      name: names[112],
      ayah: 2,
      decision: "needs_practice",
      errors: [],
      comment: "Clear and confident. Hold the long vowel for two counts.",
      teacher: TEACHER,
      reviewedAt: new Date(Date.now() - 2 * HOUR).toISOString(),
    },
  ],
};

/** Started, nothing memorized yet. */
const NOTHING_YET = {
  current: { surah: 108, name: names[108], ayah: 1, ayat: 3, ayatMemorized: 0, percent: 0 },
  surahsMemorized: 0,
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

  await expect(page.getByRole("heading", { name: "Surah Al-Ikhlas, Ayah 3" })).toBeVisible();
  await expect(page.getByText("Where Layla has reached this week")).toBeVisible();
  await expect(page.getByRole("meter", { name: "Al-Ikhlas" })).toHaveAttribute(
    "aria-valuenow",
    "50",
  );
  await expect(page.getByText("50%", { exact: true })).toBeVisible();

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
    /Ayah 4 · recorded yesterday\s*AI unsure → sent to the teacher\s*With teacher/,
    /Ayah 3 · today\s*AI check was off → sent to the teacher\s*With teacher/,
  ]);
  // No recording is kept yet, so play is off.
  await expect(
    pending.getByRole("button", { name: "Play the recording of ayah 4" }),
  ).toBeDisabled();

  const teacher = page.getByRole("region", { name: "Maryam" });
  await expect(teacher.getByText("Reviewed ayah 2 · 2 hours ago")).toBeVisible();
  await expect(
    teacher.getByText("“Clear and confident. Hold the long vowel for two counts.”"),
  ).toBeVisible();
  await expect(teacher.getByRole("button", { name: "No voice note yet" })).toBeDisabled();
  await teacher.getByRole("button", { name: "Reply" }).click();
  await expect(teacher.getByRole("textbox", { name: "Your reply to Maryam" })).toBeFocused();

  const memorized = page.getByRole("region", { name: "Memorized surahs" });
  await expect(memorized.getByText("2 surahs Layla knows by heart")).toBeVisible();
  // In the order the child learns them, from the API.
  await expect(memorized.getByRole("listitem")).toHaveText(["Al-Kawthar", "An-Nas"]);
});

test("a child with nothing memorized yet sees the empty card", async ({ page }) => {
  await mockParent(page, answer(NOTHING_YET));
  await openQuran(page);

  await expect(page.getByRole("heading", { name: "Surah Al-Kawthar, Ayah 1" })).toBeVisible();
  const memorized = page.getByRole("region", { name: "Memorized surahs" });
  await expect(memorized.getByText("None yet")).toBeVisible();
  await expect(memorized.getByText("No memorized surahs yet")).toBeVisible();
  await expect(
    memorized.getByText(
      "When Layla memorizes a surah and her teacher confirms it, it will show up here.",
    ),
  ).toBeVisible();
  await expect(memorized.getByRole("listitem")).toHaveCount(0);

  // The teacher's card shows before any review, so the parent knows what it is for.
  const teacher = page.getByRole("region", { name: "Maryam" });
  await expect(teacher.getByText("No review yet")).toBeVisible();
  await expect(
    teacher.getByText("When the teacher reviews a recitation, their note shows here."),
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
  await expect(page.getByRole("heading", { name: "Surah Al-Ikhlas, Ayah 3" })).toBeVisible();
});

test("reads right to left in Arabic, with the child's gender", async ({ page }) => {
  await mockParent(page, answer(ON_THE_WAY));
  await openQuran(page, "ar");

  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: "سورة الإخلاص، الآية 3" })).toBeVisible();
  await expect(page.getByText("وصلت Layla إلى هنا هذا الأسبوع")).toBeVisible();
  await expect(page.getByText("عند الحاجة: تراجع Maryam")).toBeVisible();
  const pending = page.getByRole("region", { name: "بانتظار المراجعة" });
  await expect(pending.getByText("الآية 4 · سُجّلت أمس")).toBeVisible();
  await expect(pending.getByText("لدى المعلّمة")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "الرد" })).toBeVisible();
  const memorized = page.getByRole("region", { name: "السور المحفوظة" });
  await expect(memorized.getByText("سورتان تحفظهما Layla")).toBeVisible();
  await expect(memorized.getByRole("listitem")).toHaveText(["الكوثر", "الناس"]);
});
