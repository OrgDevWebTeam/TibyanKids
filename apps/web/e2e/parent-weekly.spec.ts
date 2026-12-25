import { test, expect, type Page, type Route } from "@playwright/test";

// The weekly report (FE-12, BE-12) with synthetic data: the API answers are mocked, so a full
// report, a week with limited evidence, a week without a report and the errors can all be shown
// without a real child. Calls the test does not answer get a 404, which every page shows as an
// error of its own.

const PARENT = {
  token: "e2e-parent-token",
  user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
  family: { id: "f00000000000000000000001" },
};

const LAYLA = "c00000000000000000000001";

const LAST_WEEK = { from: "2026-11-30", to: "2026-12-06" };
const WEEK_BEFORE = { from: "2026-11-23", to: "2026-11-29" };

const FULL = {
  id: "w00000000000000000000001",
  ...LAST_WEEK,
  evidenceStatus: "sufficient",
  summaryTitle: { en: "A Week of Consistent Learning", ar: "أسبوع من الاستمرارية في التعلم" },
  summary: {
    en: "Layla maintained a regular learning routine across most of the week.",
    ar: "أظهر سجل تعلم Layla انتظامًا في المشاركة خلال معظم أيام الأسبوع.",
  },
  progress: [{ en: "Completed activities: 6", ar: "الأنشطة المكتملة: 6" }],
  learningTime: { totalMinutes: 90, learningDays: 5, averageMinutes: 18, days: [] },
  message: null,
};

const LIMITED = {
  id: "w00000000000000000000002",
  ...WEEK_BEFORE,
  evidenceStatus: "limited",
  progress: [{ en: "Completed activities: 1", ar: "الأنشطة المكتملة: 1" }],
  learningTime: { totalMinutes: 9, learningDays: 1, averageMinutes: 9, days: [] },
  message: {
    en: "Limited evidence. No reliable learning conclusions can be drawn for this week.",
    ar: "الأدلة محدودة. لا يمكن استخلاص نتائج تعليمية موثوقة لهذا الأسبوع.",
  },
};

/** This week, which is not over: Wednesday is today. */
const THIS_WEEK = { from: "2026-12-07", to: "2026-12-13" };

const days = (from: string, active: number[]) =>
  Array.from({ length: 7 }, (_, index) => ({
    date: new Date(Date.parse(`${from}T00:00:00Z`) + index * 86_400_000).toISOString().slice(0, 10),
    active: active.includes(index),
  }));

/** What happened in a week (GET …/insights/weekly/overview); nothing, unless told otherwise. */
const overview = (week: { from: string; to: string }, more: object = {}) => ({
  ...week,
  today: "2026-12-09",
  current: week.from === THIS_WEEK.from,
  progress: [],
  dailyActivity: days(week.from, []),
  tasks: [],
  reviews: [],
  ...more,
});

const FULL_WEEK = overview(LAST_WEEK, {
  progress: [
    { domain: "character", percentage: 72, change: 8, trend: "improved" },
    { domain: "arabic", percentage: 64, change: -8, trend: "declined" },
    { domain: "future_skills", percentage: 58, change: 0, trend: "steady" },
    { domain: "faith", percentage: 0, change: null, trend: null },
    { domain: "quran", percentage: 30, change: 30, trend: "improved" },
  ],
  dailyActivity: days(LAST_WEEK.from, [0, 1, 2, 4, 6]),
  tasks: [
    {
      id: "t1",
      title: { en: "Make your bed", ar: "رتّب سريرك" },
      text: { en: "Make your bed before breakfast.", ar: "رتّب سريرك قبل الفطور." },
      forParent: false,
      story: {
        title: { en: "The lost lantern", ar: "الفانوس الضائع" },
        notes: [{ en: "Asia gives back what is not hers.", ar: "آسيا تعيد ما ليس لها." }],
      },
      domain: "character",
      assignedAt: "2026-11-30T09:00:00.000Z",
      done: true,
      observation: "independent",
    },
    {
      id: "t2",
      title: { en: "Share your snack", ar: null },
      text: { en: null, ar: null },
      forParent: false,
      domain: "character",
      assignedAt: "2026-12-02T09:00:00.000Z",
      done: false,
      observation: "not_observed",
    },
    {
      id: "t3",
      title: { en: "Read together", ar: "نقرأ معًا" },
      text: { en: "Read one page with your child.", ar: "اقرأ صفحة مع طفلك." },
      forParent: true,
      domain: null,
      assignedAt: "2026-12-03T09:00:00.000Z",
      done: false,
      observation: null,
    },
  ],
  reviews: [
    {
      id: "r1",
      kind: "session",
      surah: null,
      ayah: null,
      text: null,
      decision: null,
      comment: "A lovely lesson today.",
      teacherName: "Huda",
      at: "2026-12-04T09:00:00.000Z",
    },
    {
      id: "r2",
      kind: "quran",
      surah: { en: "Al-Fatihah", ar: "الفاتحة" },
      ayah: 2,
      text: null,
      decision: "needs_practice",
      comment: "Hold the madd a little longer.",
      teacherName: null,
      at: "2026-12-03T09:00:00.000Z",
    },
  ],
});

type Answer = { status: number; body: unknown };

/**
 * The parent's API: one child (Layla) with consent, the weekly report of each week asked
 * (`reports`, by its first day) and the last two weeks of history. It keeps the weeks asked for.
 */
async function mockParent(
  page: Page,
  reports: Record<string, Answer | (() => Answer)>,
  /** More answers; true when it answered the call. */
  extra: (route: Route, url: URL) => Promise<boolean> = () => Promise.resolve(false),
  /** This week's overview. */
  thisWeek = overview(THIS_WEEK),
) {
  const asked: string[] = [];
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
    if (path === `/api/v1/children/${LAYLA}/insights/weekly/history`) {
      return route.fulfill({
        json: {
          status: "success",
          current: THIS_WEEK,
          weeks: [
            { ...LAST_WEEK, hasReport: true, evidenceStatus: "sufficient" },
            { ...WEEK_BEFORE, hasReport: true, evidenceStatus: "limited" },
          ],
        },
      });
    }
    if (path === `/api/v1/children/${LAYLA}/insights/weekly/overview`) {
      const from = url.searchParams.get("from") ?? THIS_WEEK.from;
      const week =
        from === THIS_WEEK.from
          ? thisWeek
          : from === LAST_WEEK.from
            ? FULL_WEEK
            : overview(WEEK_BEFORE, { dailyActivity: days(WEEK_BEFORE.from, [2]) });
      return route.fulfill({ json: { status: "success", week } });
    }
    if (path === `/api/v1/children/${LAYLA}/insights/weekly`) {
      const from = url.searchParams.get("from") ?? LAST_WEEK.from;
      asked.push(url.search);
      const answer = reports[from] ?? { status: 200, body: { status: "success", insight: null } };
      const { status, body } = typeof answer === "function" ? answer() : answer;
      return route.fulfill({ status, json: body });
    }
    if (path === `/api/v1/children/${LAYLA}/status`) {
      return route.fulfill({
        json: {
          status: "success",
          activeDays: 4,
          totalDays: 7,
          evidenceStatus: "limited",
          domains: [],
        },
      });
    }
    if (await extra(route, url)) return;
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return asked;
}

const report = (insight: unknown): Answer => ({
  status: 200,
  body: { status: "success", insight },
});

const START = { en: "Start session", ar: "ابدأ الجلسة" } as const;

/** Signs the synthetic parent in, then opens the parent dashboard. */
async function openDashboard(page: Page, locale: "en" | "ar" = "en") {
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: START[locale] }).click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/dashboard\\?child=${LAYLA}$`));
}

async function openWeekly(page: Page) {
  await openDashboard(page);
  await page.getByRole("link", { name: "Weekly reports" }).click();
  await expect(page).toHaveURL(new RegExp(`/en/dashboard/weekly\\?child=${LAYLA}$`));
  await expect(page.getByRole("heading", { name: "Weekly report", exact: true })).toBeVisible();
}

test("shows the last finished week's report, card by card", async ({ page }) => {
  const asked = await mockParent(page, { [LAST_WEEK.from]: report(FULL) });
  await openWeekly(page);

  await expect(page.getByRole("link", { name: "Weekly reports" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  // The last finished week, without from and to: the API picks it.
  expect(asked[0]).toBe("");
  await expect(page.getByLabel("From")).toHaveValue("30 Nov 2026");
  await expect(page.getByLabel("To", { exact: true })).toHaveValue("6 Dec 2026");
  await expect(page.getByText("1 week: 30 Nov 2026 to 6 Dec 2026")).toBeVisible();

  await expect(page.getByText("Summary", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 3, name: "A Week of Consistent Learning" }),
  ).toBeVisible();
  await expect(page.getByText("Layla maintained a regular learning routine")).toBeVisible();

  // Progress: the XP on each planet, Quran too
  const progress = page.getByRole("region", { name: "Progress" });
  await expect(progress.getByText("XP on each planet, compared with last week")).toBeVisible();
  await expect(progress.getByRole("meter")).toHaveCount(5);
  await expect(progress.getByRole("meter", { name: "Manners" })).toHaveAttribute(
    "aria-valuenow",
    "72",
  );
  await expect(progress.getByRole("listitem").nth(1)).toContainText("Arabic−8%");
  await expect(progress.getByRole("listitem").nth(4)).toContainText("Quran+30%");

  // Consistency: the week's seven days
  await expect(page.getByText("5 active days · 2 rest days")).toBeVisible();
  const dayItems = page.getByRole("region", { name: "Consistency" }).getByRole("listitem");
  await expect(dayItems).toHaveCount(7);
  await expect(dayItems.nth(0)).toContainText("Mon, active");
  await expect(dayItems.nth(3)).toContainText("Thu, rest day");
  await expect(
    page.getByText("A gentle rhythm — about 18 minutes a day. Rest days are healthy."),
  ).toBeVisible();

  // The week's tasks and the teachers' reviews, in place of the design's last two cards
  await expect(page.getByRole("heading", { name: "Recommended actions" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Needs reinforcement" })).toHaveCount(0);
});

test("lists the week's tasks with what they say, done and not done", async ({ page }) => {
  await mockParent(page, { [LAST_WEEK.from]: report(FULL) });
  await openWeekly(page);

  const tasks = page.getByRole("region", { name: "Tasks of the week" });
  await expect(tasks.getByText("1 of 2 done")).toBeVisible();
  const done = tasks.getByRole("list", { name: "Done", exact: true }).getByRole("listitem");
  await expect(done).toHaveCount(1);
  await expect(done).toContainText("Make your bed");
  await expect(done).toContainText("Make your bed before breakfast.");
  await expect(done).toContainText("Asia gives back what is not hers.");
  await expect(done).toContainText("Manners · on their own");
  const open = tasks.getByRole("list", { name: "Not done" }).getByRole("listitem");
  await expect(open).toHaveCount(1);
  await expect(open).toContainText("Manners · not yet");
  // Suggested to the parents: apart, and not counted
  const family = tasks.getByRole("list", { name: "Family tasks" }).getByRole("listitem");
  await expect(family).toHaveCount(1);
  await expect(family).toContainText("Read together");
  await expect(family).toContainText("Read one page with your child.");
});

test("shows what the teachers said that week", async ({ page }) => {
  await mockParent(page, { [LAST_WEEK.from]: report(FULL) });
  await openWeekly(page);

  const reviews = page.getByRole("region", { name: "Teacher reviews" }).getByRole("listitem");
  await expect(reviews).toHaveCount(2);
  await expect(reviews.nth(0)).toContainText("Note after the lesson");
  await expect(reviews.nth(0)).toContainText("Huda");
  await expect(reviews.nth(0)).toContainText("A lovely lesson today.");
  await expect(reviews.nth(1)).toContainText("Surah Al-Fatihah, Ayah 2");
  await expect(reviews.nth(1)).toContainText("Needs practice");
  await expect(reviews.nth(1)).toContainText("Hold the madd a little longer.");
});

test("without a finished week, it opens on this week so far", async ({ page }) => {
  const thisWeek = overview(THIS_WEEK, { dailyActivity: days(THIS_WEEK.from, [0]) });
  const asked = await mockParent(page, {}, undefined, thisWeek);
  await openWeekly(page);

  await expect(page.getByLabel("From")).toHaveValue("7 Dec 2026");
  await expect(
    page.getByRole("heading", { name: "This week’s report is on its way" }),
  ).toBeVisible();
  // Only a day that is over is a rest day
  await expect(page.getByText("1 active day · 1 rest day")).toBeVisible();
  const dayItems = page.getByRole("region", { name: "Consistency" }).getByRole("listitem");
  await expect(dayItems.nth(2)).toContainText("Wed, still to come");
  await expect(page.getByText("No tasks were given this week.")).toBeVisible();
  await expect(page.getByText("No teacher reviews this week.")).toBeVisible();
  // The API has no report for this week, so it is never asked for one
  expect(asked.every((query) => query === "")).toBe(true);
});

test("an earlier week with limited evidence says so and draws no rhythm", async ({ page }) => {
  const asked = await mockParent(page, {
    [LAST_WEEK.from]: report(FULL),
    [WEEK_BEFORE.from]: report(LIMITED),
  });
  await openWeekly(page);
  await expect(page.getByText("5 active days · 2 rest days")).toBeVisible();

  // The design's date picker: any day of a week stands for the whole week.
  await page.getByLabel("From").click();
  const picker = page.getByRole("dialog", { name: "Pick dates" });
  await expect(picker.getByText("November 2026")).toBeVisible();
  // A day of a week without a report cannot be picked.
  await expect(picker.getByRole("button", { name: "2 Nov 2026", exact: true })).toBeDisabled();
  await picker.getByRole("button", { name: "26 Nov 2026", exact: true }).click();
  await expect(picker.getByText("1 week: 23 Nov 2026 to 29 Nov 2026")).toBeVisible();
  await expect(picker.getByRole("button", { name: "23 Nov 2026", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await picker.getByRole("button", { name: "Apply" }).click();
  await expect(picker).toHaveCount(0);

  await expect(page.getByText("Summary", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /Limited evidence\. No reliable learning conclusions/ }),
  ).toBeVisible();
  expect(asked.at(-1)).toBe(`?from=${WEEK_BEFORE.from}&to=${WEEK_BEFORE.to}`);
  await expect(page.getByLabel("To", { exact: true })).toHaveValue("29 Nov 2026");
  await expect(page.getByText("1 active day · 6 rest days")).toBeVisible();
  await expect(page.getByText(/A gentle rhythm/)).toHaveCount(0);
  await expect(page.getByText("No teacher reviews this week.")).toBeVisible();
});

test("the date picker closes with Escape or Cancel and keeps the week", async ({ page }) => {
  const asked = await mockParent(page, { [LAST_WEEK.from]: report(FULL) });
  await openWeekly(page);
  await expect(page.getByText("5 active days · 2 rest days")).toBeVisible();
  const calls = asked.length;

  const from = page.getByLabel("From");
  await from.press("Enter");
  const picker = page.getByRole("dialog", { name: "Pick dates" });
  await expect(picker).toBeVisible();
  await expect(picker.getByRole("button", { name: "30 Nov 2026", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await expect(from).toBeFocused();

  await from.click();
  await picker.getByRole("button", { name: "Cancel" }).click();
  await expect(picker).toHaveCount(0);
  await expect(page.getByLabel("To", { exact: true })).toHaveValue("6 Dec 2026");
  expect(asked).toHaveLength(calls);
});

test("a week with nothing in it says its report is on its way, with the days gathered", async ({
  page,
}) => {
  await mockParent(page, {});
  await openWeekly(page);

  await expect(
    page.getByRole("heading", { name: "This week’s report is on its way" }),
  ).toBeVisible();
  await expect(
    page.getByText("We need a few more days of activity to write a useful insight"),
  ).toBeVisible();
  // "States · Weekly report not ready": the card alone, no report cards (Osama, 15/12).
  await expect(page.getByText("4 of 7 days gathered")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Progress" })).toHaveCount(0);
});

test("a failed load can be tried again", async ({ page }) => {
  // The API fails until the parent tries again (the page may ask more than once on load).
  let failing = true;
  await mockParent(page, {
    [LAST_WEEK.from]: () =>
      failing ? { status: 500, body: { message: "Server error" } } : report(FULL),
  });
  await openWeekly(page);

  await expect(page.getByRole("alert")).toContainText("We could not load the weekly report.");
  failing = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("5 active days · 2 rest days")).toBeVisible();
});

test("the report's notice in the inbox opens the Weekly reports tab", async ({ page }) => {
  await mockParent(page, { [LAST_WEEK.from]: report(FULL) }, async (route, url) => {
    if (url.pathname === "/api/v1/notifications") {
      await route.fulfill({
        json: {
          status: "success",
          unread: 1,
          next: null,
          notifications: [
            {
              id: "n00000000000000000000001",
              type: "weekly_insight",
              title: {
                en: "Weekly report available: 2026-11-30 - 2026-12-06",
                ar: "التقرير الأسبوعي متاح: 2026-11-30 - 2026-12-06",
              },
              childId: LAYLA,
              weeklyInsightId: FULL.id,
              read: false,
              createdAt: "2026-12-07T06:00:00.000Z",
            },
          ],
        },
      });
      return true;
    }
    if (url.pathname.endsWith("/read")) {
      await route.fulfill({ json: { status: "success" } });
      return true;
    }
    return false;
  });
  await openDashboard(page);
  await page.getByRole("link", { name: "Notifications" }).first().click();

  await expect(
    page.getByText("The week of 30 Nov to 6 Dec. Open it to read the report."),
  ).toBeVisible();
  await page.getByRole("button", { name: /Layla’s weekly report is ready/ }).click();
  await expect(page).toHaveURL(new RegExp(`/en/dashboard/weekly\\?child=${LAYLA}$`));
  await expect(page.getByText("5 active days · 2 rest days")).toBeVisible();
});

test("the report reads right to left in Arabic", async ({ page }) => {
  await mockParent(page, { [LAST_WEEK.from]: report(FULL) });
  await openDashboard(page, "ar");
  await page.getByRole("link", { name: "التقارير الأسبوعية" }).click();

  await expect(page.getByRole("heading", { name: "التقرير الأسبوعي", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("textbox", { name: "إلى", exact: true })).toHaveValue(
    "6 ديسمبر 2026",
  );
  await expect(page.getByText("أسبوع واحد: من 30 نوفمبر 2026 إلى 6 ديسمبر 2026")).toBeVisible();
  await expect(page.getByRole("heading", { name: "التقدّم" })).toBeVisible();
  await expect(page.getByText("5 أيام نشطة · يوما راحة")).toBeVisible();
  await expect(page.getByText("إيقاع لطيف — نحو 18 دقيقة يوميًا. أيام الراحة صحية.")).toBeVisible();
  const tasks = page.getByRole("region", { name: "مهام الأسبوع" });
  await expect(tasks.getByText("أُنجز 1 من 2")).toBeVisible();
  await expect(tasks.getByText("رتّب سريرك قبل الفطور.")).toBeVisible();
  const reviews = page.getByRole("region", { name: "مراجعات المعلّمة" });
  await expect(reviews.getByText("سورة الفاتحة، الآية 2")).toBeVisible();
});
