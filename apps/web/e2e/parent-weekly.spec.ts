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
  progress: [
    { en: "Completed activities: 6", ar: "الأنشطة المكتملة: 6" },
    { en: "Quran attempts: 3", ar: "محاولات التلاوة: 3" },
  ],
  consistency: [{ en: "Active learning days: 5 of 7", ar: "أيام التعلم النشط: 5 من 7" }],
  reinforcement: [
    {
      en: "Recitation results requiring clarification: 1",
      ar: "نتائج التلاوة غير المؤكدة: 1",
      // The line under it, once the API sends it (asked of Maya).
      detail: {
        en: "Layla mixed them up in 4 of 10 words",
        ar: "خلطت ليلى بينهما في 4 من 10 كلمات",
      },
    },
  ],
  recommendedActions: [
    {
      en: "Suggested family activity: Plant a seed together",
      ar: "نشاط أسري مقترح: Plant a seed together",
      contentId: "d00000000000000000000001",
      reasonRule: "rotate",
      rulesVersion: "1",
    },
  ],
  message: null,
};

const LIMITED = {
  id: "w00000000000000000000002",
  ...WEEK_BEFORE,
  evidenceStatus: "limited",
  progress: [
    { en: "Completed activities: 1", ar: "الأنشطة المكتملة: 1" },
    { en: "Quran attempts: 0", ar: "محاولات التلاوة: 0" },
  ],
  consistency: [{ en: "Active learning days: 1 of 7", ar: "أيام التعلم النشط: 1 من 7" }],
  reinforcement: [],
  recommendedActions: [],
  message: {
    en: "Limited evidence. No reliable learning conclusions can be drawn for this week.",
    ar: "الأدلة محدودة. لا يمكن استخلاص نتائج تعليمية موثوقة لهذا الأسبوع.",
  },
};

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
          weeks: [
            { ...LAST_WEEK, hasReport: true, evidenceStatus: "sufficient" },
            { ...WEEK_BEFORE, hasReport: true, evidenceStatus: "limited" },
          ],
        },
      });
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
  await expect(page.getByLabel("To")).toHaveValue("6 Dec 2026");
  await expect(page.getByText("1 week: 30 Nov 2026 to 6 Dec 2026")).toBeVisible();

  await expect(page.getByRole("heading", { name: "Progress" })).toBeVisible();
  await expect(page.getByText("Completed activities: 6")).toBeVisible();
  await expect(page.getByText("Active learning days: 5 of 7")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Needs reinforcement" })).toBeVisible();
  await expect(page.getByText("Recitation results requiring clarification: 1")).toBeVisible();
  await expect(page.getByText("Layla mixed them up in 4 of 10 words")).toBeVisible();
  await expect(page.getByText(/Pick one — .Layla.’s next journey adapts/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recommended actions" })).toBeVisible();
  await expect(page.getByText("Suggested family activity: Plant a seed together")).toBeVisible();
  // Enough evidence: no "limited evidence" summary.
  await expect(page.getByText("Summary", { exact: true })).toHaveCount(0);
});

test("an earlier week with limited evidence says so and keeps its empty cards", async ({
  page,
}) => {
  const asked = await mockParent(page, {
    [LAST_WEEK.from]: report(FULL),
    [WEEK_BEFORE.from]: report(LIMITED),
  });
  await openWeekly(page);
  await expect(page.getByText("Completed activities: 6")).toBeVisible();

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
  await expect(page.getByLabel("To")).toHaveValue("29 Nov 2026");
  await expect(page.getByText("Completed activities: 1")).toBeVisible();
  // Every card stays, empty (Osama, 15/12).
  await expect(page.getByRole("heading", { name: "Needs reinforcement" })).toBeVisible();
  await expect(page.getByText("Nothing needs reinforcement yet.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recommended actions" })).toBeVisible();
  await expect(
    page.getByText("Ideas to do together appear once the week has some activity."),
  ).toBeVisible();
});

test("the date picker closes with Escape or Cancel and keeps the week", async ({ page }) => {
  const asked = await mockParent(page, { [LAST_WEEK.from]: report(FULL) });
  await openWeekly(page);
  await expect(page.getByText("Completed activities: 6")).toBeVisible();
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
  await expect(page.getByLabel("To")).toHaveValue("6 Dec 2026");
  expect(asked).toHaveLength(calls);
});

test("a week without a report says it is on its way, with the days gathered", async ({ page }) => {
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
  await expect(page.getByText("Nothing needs reinforcement yet.")).toHaveCount(0);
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
  await expect(page.getByText("Completed activities: 6")).toBeVisible();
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
  await expect(page.getByText("Completed activities: 6")).toBeVisible();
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
  await expect(page.getByText("الأنشطة المكتملة: 6")).toBeVisible();
  await expect(page.getByRole("heading", { name: "إجراءات مقترحة" })).toBeVisible();
});

/** A report from #163 and #169: the week in a few words, its days, and two activities to add. */
const SUMMARISED = {
  ...FULL,
  summaryTitle: { en: "A Week of Consistent Learning", ar: "أسبوع من الاستمرارية في التعلم" },
  summary: {
    en: "Layla maintained a regular learning routine across most of the week.",
    ar: "أظهر سجل تعلم Layla انتظامًا في المشاركة خلال معظم أيام الأسبوع.",
  },
  // Monday first, as the API counts the week.
  dailyActivity: [
    "2026-11-30",
    "2026-12-01",
    "2026-12-02",
    "2026-12-03",
    "2026-12-04",
    "2026-12-05",
    "2026-12-06",
  ].map((date, index) => ({ date, active: index !== 3 && index !== 5 })),
  recommendedActions: [
    ...FULL.recommendedActions,
    {
      en: "Suggested family activity: Take turns choosing the story",
      ar: "نشاط أسري مقترح: Take turns choosing the story",
      contentId: "d00000000000000000000002",
      reasonRule: "rotate",
      rulesVersion: "1",
    },
  ],
};

test("shows the week in a few words and its days, and adds an activity to the family tasks", async ({
  page,
}) => {
  const added: string[] = [];
  await mockParent(page, { [LAST_WEEK.from]: report(SUMMARISED) }, async (route, url) => {
    const prefix = `/api/v1/children/${LAYLA}/insights/weekly/${FULL.id}/tasks/`;
    if (!url.pathname.startsWith(prefix) || route.request().method() !== "POST") return false;
    const contentId = url.pathname.slice(prefix.length);
    added.push(contentId);
    if (contentId.endsWith("2")) {
      await route.fulfill({
        status: 409,
        json: { message: "Recommended task is no longer available" },
      });
    } else {
      await route.fulfill({
        status: 201,
        json: { status: "success", assignmentId: "a1", duplicate: false },
      });
    }
    return true;
  });
  await openWeekly(page);

  await expect(page.getByText("Summary", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 3, name: "A Week of Consistent Learning" }),
  ).toBeVisible();
  await expect(page.getByText("Layla maintained a regular learning routine")).toBeVisible();

  await expect(page.getByText("5 active days · 2 rest days")).toBeVisible();
  const days = page.getByRole("listitem").filter({ hasText: /(Sun|Mon|Tue|Wed|Thu|Fri|Sat), / });
  await expect(days).toHaveCount(7);
  await expect(days.nth(0)).toContainText("Mon, active");
  await expect(days.nth(3)).toContainText("Thu, rest day");
  // The days stand for the API's "Active learning days" line.
  await expect(page.getByText("Active learning days: 5 of 7")).toHaveCount(0);

  const actions = page.getByRole("region", { name: "Recommended actions" }).getByRole("listitem");
  await actions.nth(0).getByRole("button", { name: "Add to family tasks" }).click();
  await expect(actions.nth(0).getByRole("status")).toHaveText("Added to family tasks");
  await expect(actions.nth(0).getByRole("button")).toHaveCount(0);

  await actions.nth(1).getByRole("button", { name: "Add to family tasks" }).click();
  await expect(actions.nth(1).getByRole("alert")).toHaveText(
    "This activity is no longer available.",
  );
  await expect(actions.nth(1).getByRole("button")).toHaveCount(0);
  expect(added).toEqual(["d00000000000000000000001", "d00000000000000000000002"]);
});

test("counts the active and rest days in Arabic", async ({ page }) => {
  await mockParent(page, { [LAST_WEEK.from]: report(SUMMARISED) });
  await openDashboard(page, "ar");
  await page.getByRole("link", { name: "التقارير الأسبوعية" }).click();

  await expect(page.getByText("5 أيام نشطة · يوما راحة")).toBeVisible();
  await expect(page.getByRole("button", { name: "أضيفوها للمهام العائلية" })).toHaveCount(2);
});

/** A report from #175: a percentage per domain and its change from the week before. */
const WITH_BARS = {
  ...FULL,
  subjectPercentages: [
    { domain: "character", percentage: 72, previousPercentage: 64, change: 8, trend: "improved" },
    { domain: "arabic", percentage: 64, previousPercentage: 72, change: -8, trend: "declined" },
    { domain: "future_skills", percentage: 58, previousPercentage: 58, change: 0, trend: "steady" },
    { domain: "faith", percentage: null, previousPercentage: null, change: null, trend: null },
  ],
};

test("draws a bar per domain with its change from last week", async ({ page }) => {
  await mockParent(page, { [LAST_WEEK.from]: report(WITH_BARS) });
  await openWeekly(page);

  const progress = page.getByRole("region", { name: "Progress" });
  await expect(progress.getByText("Compared with last week")).toBeVisible();
  const bars = progress.getByRole("meter");
  await expect(bars).toHaveCount(4);
  await expect(progress.getByRole("meter", { name: "Character" })).toHaveAttribute(
    "aria-valuenow",
    "72",
  );
  await expect(progress.getByText("+8%")).toBeVisible();
  await expect(progress.getByText("−8%")).toBeVisible();
  await expect(progress.getByText("Steady")).toBeVisible();
  await expect(progress.getByRole("meter", { name: "Faith" })).toHaveAttribute(
    "aria-valuetext",
    "Not assessed yet",
  );
  // The bars take the place of the API's lines.
  await expect(page.getByText("Completed activities: 6")).toHaveCount(0);
});

test("draws the domain bars in Arabic", async ({ page }) => {
  await mockParent(page, { [LAST_WEEK.from]: report(WITH_BARS) });
  await openDashboard(page, "ar");
  await page.getByRole("link", { name: "التقارير الأسبوعية" }).click();

  const progress = page.getByRole("region", { name: "التقدّم" });
  await expect(progress.getByText("مقارنةً بالأسبوع الماضي")).toBeVisible();
  await expect(progress.getByRole("meter")).toHaveCount(4);
  await expect(progress.getByText("ثابت")).toBeVisible();
});

/** A report from #173: about how many minutes a day, and each activity's minutes and domain. */
const WITH_MINUTES = {
  ...SUMMARISED,
  learningTime: { totalMinutes: 90, learningDays: 5, averageMinutes: 18, days: [] },
  recommendedActions: SUMMARISED.recommendedActions.map((action, index) =>
    index === 0
      ? { ...action, minutes: 5, domain: "arabic" }
      : { ...action, minutes: null, domain: null },
  ),
};

test("says about how many minutes a day, and each activity's minutes and domain", async ({
  page,
}) => {
  await mockParent(page, { [LAST_WEEK.from]: report(WITH_MINUTES) });
  await openWeekly(page);

  await expect(
    page.getByText("A gentle rhythm — about 18 minutes a day. Rest days are healthy."),
  ).toBeVisible();
  const actions = page.getByRole("region", { name: "Recommended actions" }).getByRole("listitem");
  await expect(actions.first().getByText("5 min · Arabic")).toBeVisible();
  // An activity without minutes or domain has no line for them.
  await expect(actions.nth(1).getByText(/min ·|·/)).toHaveCount(0);
});

test("names a Character activity's value instead of its domain", async ({ page }) => {
  const patience = { code: "CH-1", name: { en: "Patience", ar: "الصبر" } };
  const recommendedActions = SUMMARISED.recommendedActions.map((action) => ({
    ...action,
    minutes: 5,
    domain: "character",
    competencies: [patience],
  }));
  await mockParent(page, { [LAST_WEEK.from]: report({ ...SUMMARISED, recommendedActions }) });
  await openWeekly(page);

  const actions = page.getByRole("region", { name: "Recommended actions" }).getByRole("listitem");
  await expect(actions.first().getByText("5 min · Patience")).toBeVisible();
});

test("says the minutes in Arabic", async ({ page }) => {
  await mockParent(page, { [LAST_WEEK.from]: report(WITH_MINUTES) });
  await openDashboard(page, "ar");
  await page.getByRole("link", { name: "التقارير الأسبوعية" }).click();

  await expect(page.getByText("إيقاع لطيف — نحو 18 دقيقة يوميًا. أيام الراحة صحية.")).toBeVisible();
  await expect(page.getByText("5 دقائق · العربية")).toBeVisible();
});

test("a week with limited evidence draws no rhythm from its minutes", async ({ page }) => {
  await mockParent(page, {
    [LAST_WEEK.from]: report({ ...WITH_MINUTES, evidenceStatus: "limited" }),
  });
  await openWeekly(page);

  await expect(page.getByRole("heading", { name: "Consistency" })).toBeVisible();
  await expect(page.getByText(/A gentle rhythm/)).toHaveCount(0);
});
