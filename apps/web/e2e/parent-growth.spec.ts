import { test, expect, type Page } from "@playwright/test";

// Child growth (FE-10) with the growth history (BE-18), on synthetic data: the API answers are
// mocked, so 8 weeks with gaps can be shown without a real child. Calls the test does not answer
// get a 404, which every page shows as an error of its own.

const PARENT = {
  token: "e2e-parent-token",
  user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
  family: { id: "f00000000000000000000001" },
};

const LAYLA = "c00000000000000000000001";

type Level = number | null;

const domain = (name: string, level: Level) => ({
  domain: name,
  totalCompetencies: 4,
  assessedCompetencies: level === null ? 0 : 2,
  status: level === null ? "not_assessed" : "assessed",
  level,
  confidence: level === null ? null : "medium",
  evidenceCount: level === null ? 0 : 3,
  // In the history: the minutes a day on the planet
  minutes: (level ?? 0) * 5,
});

// 8 weeks from Monday 12 Oct 2026 (week 42) to Sunday 6 Dec 2026 (week 49). Arabic starts in
// week 3, and Faith had no time in weeks 4 and 5.
const MONDAYS = [
  "2026-10-12",
  "2026-10-19",
  "2026-10-26",
  "2026-11-02",
  "2026-11-09",
  "2026-11-16",
  "2026-11-23",
  "2026-11-30",
];
const CHARACTER: Level[] = [1, 1, 2, 2, 2, 3, 3, 4];
const ARABIC: Level[] = [null, null, 1, 1, 2, 2, 2, 3];
const FUTURE: Level[] = [0, 1, 1, 1, 1, 1, 2, 2];
const FAITH: Level[] = [2, 2, 3, null, null, 3, 4, 4];

const addDays = (day: string, days: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const HISTORY = MONDAYS.map((from, week) => ({
  from,
  to: addDays(from, 6),
  domains: [
    domain("faith", FAITH[week] ?? null),
    domain("quran", null),
    domain("arabic", ARABIC[week] ?? null),
    domain("character", CHARACTER[week] ?? null),
    domain("future_skills", FUTURE[week] ?? null),
  ],
}));

// The last 6 completed months (period=month), one point a month, from 1 Jun to 30 Nov 2026.
const MONTH_STARTS = [
  "2026-06-01",
  "2026-07-01",
  "2026-08-01",
  "2026-09-01",
  "2026-10-01",
  "2026-11-01",
];
const MONTH_ENDS = [
  "2026-06-30",
  "2026-07-31",
  "2026-08-31",
  "2026-09-30",
  "2026-10-31",
  "2026-11-30",
];
const MONTHS = MONTH_STARTS.map((from, index) => ({
  from,
  to: MONTH_ENDS[index],
  domains: [
    domain("faith", index < 2 ? null : 2),
    domain("quran", null),
    domain("arabic", index < 3 ? null : 1),
    domain("character", Math.min(index, 4)),
    domain("future_skills", 1),
  ],
}));

const NARRATIVE = {
  week: {
    en: "Growth improved during the selected period.",
    ar: "شهد النمو تحسنًا خلال الفترة المحددة.",
  },
  month: {
    en: "Growth levels remained steady during the selected period.",
    ar: "حافظت مستويات النمو على استقرارها خلال الفترة المحددة.",
  },
};

const GROWTH = {
  status: "success",
  childId: LAYLA,
  domains: [
    { ...domain("faith", 4), nextGoal: null },
    { ...domain("quran", null), nextGoal: null },
    { ...domain("arabic", 3), nextGoal: null },
    { ...domain("character", 4), nextGoal: null },
    { ...domain("future_skills", 2), nextGoal: null },
  ],
  recentEvidence: [],
};

/** Layla's Growth Map with the history of the period the page asks for (#174). */
const byPeriod = (period: string | null) =>
  period === "month" || period === "year"
    ? { ...GROWTH, period, history: MONTHS, narrative: NARRATIVE.month }
    : { ...GROWTH, period: "week", history: HISTORY, narrative: NARRATIVE.week };

/**
 * The parent's API: one child (Layla) with consent, and her Growth Map. A function answers each
 * growth request from its period; the periods asked for are kept in `asked`.
 */
async function mockParent(
  page: Page,
  growth: unknown | ((period: string | null) => unknown),
  asked: (string | null)[] = [],
) {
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
    if (path === `/api/v1/children/${LAYLA}/growth`) {
      const params = new URL(route.request().url()).searchParams;
      const period = params.get("period");
      // Days picked in From and To go with the period.
      asked.push(
        params.has("from") ? `${period} ${params.get("from")} ${params.get("to")}` : period,
      );
      return route.fulfill({ json: typeof growth === "function" ? growth(period) : growth });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
}

const TEXT = {
  en: {
    start: "Start session",
    tab: "Child growth",
  },
  ar: { start: "ابدأ الجلسة", tab: "نموّ الطفل" },
} as const;

/** Signs the synthetic parent in, then opens Child growth. */
async function openGrowth(page: Page, locale: "en" | "ar" = "en") {
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: TEXT[locale].start }).click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/dashboard\\?child=${LAYLA}$`), {
    timeout: 20000,
  });
  await page.getByRole("link", { name: TEXT[locale].tab }).click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/dashboard/growth\\?child=${LAYLA}$`), {
    timeout: 20000,
  });
}

test("draws 8 weeks of time on the planets, one line for each", async ({ page }) => {
  await mockParent(page, byPeriod);
  await openGrowth(page);

  const history = page.getByRole("region", { name: "Growth history" });
  await expect(history).toBeVisible();
  await expect(history.getByLabel("From")).toHaveValue("12 Oct 2026 · Day one");
  await expect(history.getByLabel("To")).toHaveValue("6 Dec 2026 · Today");
  await expect(history.getByText("8 weeks: 12 Oct 2026 to 6 Dec 2026")).toBeVisible();

  // The axis names each week by its number in the year, oldest first.
  const chart = page.getByTestId("growth-chart");
  await expect(chart.locator("li")).toHaveText([
    "W42",
    "W43",
    "W44",
    "W45",
    "W46",
    "W47",
    "W48",
    "W49",
  ]);
  await expect(chart.locator("polyline")).toHaveCount(4);
  await expect(page.getByRole("heading", { name: "Stories" })).toBeVisible();
  await expect(page.getByText("Future Skills")).toHaveCount(0);
  await expect(page.getByText("Progress on the learning planets")).toHaveCount(0);

  // The same numbers for screen readers.
  const table = page.getByRole("table", { name: "Growth history, week by week" });
  const first = table.getByRole("row", { name: /W42/ });
  await expect(first.getByRole("cell")).toHaveText([
    "5 minutes a day",
    "0 minutes a day",
    "0 minutes a day",
    "10 minutes a day",
  ]);

  // Each card's weekly bars: Arabic had no time in its first two weeks.
  const arabic = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "Arabic" }) });
  const bars = arabic.getByTestId("weekly-bars").locator("span");
  await expect(bars).toHaveCount(8);
  await expect(bars.nth(0)).toHaveAttribute("data-minutes", "0");
  await expect(bars.nth(7)).toHaveAttribute("data-minutes", "15");

  // The API's line about the period, in the design's green row under the chart.
  await expect(history.getByText(NARRATIVE.week.en)).toBeVisible();

  const span = page.getByRole("group", { name: "Time span" });
  await expect(span.getByRole("button", { name: "Week" })).toHaveAttribute("aria-pressed", "true");
});

test("From and To open the date picker, and the days picked go to the API", async ({ page }) => {
  const asked: (string | null)[] = [];
  await mockParent(page, byPeriod, asked);
  await openGrowth(page);
  const history = page.getByRole("region", { name: "Growth history" });
  await expect(history.getByLabel("From")).toHaveValue("12 Oct 2026 · Day one");

  await history.getByLabel("From").click();
  const picker = page.getByRole("dialog", { name: "Pick dates" });
  await expect(picker.getByText("October 2026")).toBeVisible();
  await picker.getByRole("button", { name: "Next month" }).click();
  await expect(picker.getByText("November 2026")).toBeVisible();
  // Start, then end; Apply waits for the end.
  await picker.getByRole("button", { name: "2 Nov 2026", exact: true }).click();
  await expect(picker.getByRole("button", { name: "Apply" })).toBeDisabled();
  await picker.getByRole("button", { name: "29 Nov 2026", exact: true }).click();
  await expect(picker.getByText("4 weeks: 2 Nov 2026 to 29 Nov 2026")).toBeVisible();
  await picker.getByRole("button", { name: "Apply" }).click();

  await expect(picker).toHaveCount(0);
  await expect.poll(() => asked.at(-1)).toBe("week 2026-11-02 2026-11-29");
  // Picked days have no "Day one" and "Today".
  await expect(history.getByLabel("From")).toHaveValue("12 Oct 2026");
});

test("Month and Year ask the API for that period and draw a point a month", async ({ page }) => {
  const asked: (string | null)[] = [];
  await mockParent(page, byPeriod, asked);
  await openGrowth(page);

  const history = page.getByRole("region", { name: "Growth history" });
  await expect(history.getByText("8 weeks: 12 Oct 2026 to 6 Dec 2026")).toBeVisible();

  const span = page.getByRole("group", { name: "Time span" });
  await span.getByRole("button", { name: "Month" }).click();
  await expect(span.getByRole("button", { name: "Month" })).toHaveAttribute("aria-pressed", "true");
  await expect(span.getByRole("button", { name: "Week" })).toHaveAttribute("aria-pressed", "false");

  await expect(history.getByText("6 months: 1 Jun 2026 to 30 Nov 2026")).toBeVisible();
  await expect(history.getByText("One report from day one to today")).toBeVisible();
  await expect(history.getByLabel("From")).toHaveValue("1 Jun 2026 · Day one");
  await expect(history.getByLabel("To")).toHaveValue("30 Nov 2026 · Today");
  await expect(page.getByTestId("growth-chart").locator("li")).toHaveText([
    "Jun",
    "Jul",
    "Aug",
    "Sept",
    "Oct",
    "Nov",
  ]);
  await expect(history.getByText(NARRATIVE.month.en)).toBeVisible();
  const table = page.getByRole("table", { name: "Growth history, month by month" });
  await expect(table.getByRole("row", { name: "June 2026" }).getByRole("cell")).toHaveText([
    "0 minutes a day",
    "0 minutes a day",
    "5 minutes a day",
    "0 minutes a day",
  ]);

  // Each card's bars follow the period: 6 months.
  const manners = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "Manners" }) });
  await expect(manners.getByTestId("weekly-bars").locator("span")).toHaveCount(6);

  await span.getByRole("button", { name: "Year" }).click();
  await expect(span.getByRole("button", { name: "Year" })).toHaveAttribute("aria-pressed", "true");
  // The dashboard and the tab ask for weeks first; every request names its period.
  await expect.poll(() => asked.slice(-2)).toEqual(["month", "year"]);
  expect(asked).not.toContain(null);
});

test("a child added this week has a line of days, from the day they were added", async ({
  page,
}) => {
  const days = ["2026-12-21", "2026-12-22", "2026-12-23"].map((day, index) => ({
    from: day,
    to: day,
    domains: [domain("arabic", index === 0 ? null : index + 1), domain("faith", null)],
  }));
  await mockParent(page, {
    ...GROWTH,
    period: "week",
    step: "day",
    createdOn: "2026-12-21",
    history: days,
  });
  await openGrowth(page);

  const history = page.getByRole("region", { name: "Growth history" });
  await expect(history.getByLabel("From")).toHaveValue("21 Dec 2026 · Day one");
  await expect(history.getByLabel("To")).toHaveValue("23 Dec 2026 · Today");
  await expect(history.getByText("3 days: 21 Dec 2026 to 23 Dec 2026")).toBeVisible();
  const chart = page.getByTestId("growth-chart");
  await expect(chart.locator("li")).toHaveText(["21 Dec", "22 Dec", "23 Dec"]);
  await expect(chart.locator('polyline[data-domain="arabic"]')).toHaveCount(1);
  await expect(page.getByRole("table", { name: "Growth history, day by day" })).toHaveCount(1);
});

test("without a history, the page keeps the domain cards only", async ({ page }) => {
  await mockParent(page, GROWTH);
  await openGrowth(page);

  await expect(page.getByRole("heading", { name: "Manners" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Growth history" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Time span" })).toHaveCount(0);
  await expect(page.getByTestId("weekly-bars")).toHaveCount(0);
});

test("a card shows the domain's sentence and what the child did", async ({ page }) => {
  const growth = {
    ...GROWTH,
    domains: GROWTH.domains.map((item) =>
      item.domain === "character"
        ? {
            ...item,
            summary: {
              en: "Honesty and generosity show up in daily choices.",
              ar: "الصدق والكرم يظهران في الاختيارات اليومية.",
            },
            counts: { observations: 14, storyDecisions: 9 },
          }
        : item,
    ),
  };
  await mockParent(page, growth);
  await openGrowth(page);

  const card = (name: string) =>
    page.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });
  await expect(
    card("Manners").getByText("Honesty and generosity show up in daily choices."),
  ).toBeVisible();
  await expect(card("Manners").getByText("14 observations · 9 story decisions")).toBeVisible();
  // Without a sentence, a card says what will come.
  await expect(
    card("Faith").getByText("Lessons and family tasks will show what comes next."),
  ).toBeVisible();

  await page.goto(`/ar/dashboard/growth?child=${LAYLA}`);
  await expect(
    card("الأخلاق").getByText("الصدق والكرم يظهران في الاختيارات اليومية."),
  ).toBeVisible();
  await expect(card("الأخلاق").getByText("14 ملاحظةً · 9 قرارات في القصص")).toBeVisible();
});

test("in the dark theme each domain takes the design's dark colours", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await mockParent(page, byPeriod);
  await openGrowth(page);

  const manners = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "Manners" }) });
  const bar = manners.getByTestId("weekly-bars").locator("span").last();
  await expect(bar).toHaveCSS("background-color", "rgb(255, 122, 89)");
  await expect(manners.getByText("Strong")).toHaveCSS("color", "rgb(255, 180, 159)");

  // The theme is the app's own choice: picking light wins over a dark device.
  await page.getByRole("button", { name: "Dark mode" }).click();
  await expect(bar).toHaveCSS("background-color", "rgb(240, 72, 40)");
});

test("in Arabic the chart runs from the right, oldest week first", async ({ page }) => {
  await mockParent(page, byPeriod);
  await openGrowth(page, "ar");

  const history = page.getByRole("region", { name: "سجلّ النمو" });
  await expect(history.getByText("8 أسابيع: من 12 أكتوبر 2026 إلى 6 ديسمبر 2026")).toBeVisible();
  const labels = page.getByTestId("growth-chart").locator("li");
  await expect(labels.first()).toHaveText("أ42");
  const oldest = await labels.first().boundingBox();
  const newest = await labels.last().boundingBox();
  expect(oldest && newest && oldest.x > newest.x).toBe(true);
  await expect(history.getByText(NARRATIVE.week.ar)).toBeVisible();

  await page.getByRole("button", { name: "شهر" }).click();
  await expect(history.getByText("6 أشهر: من 1 يونيو 2026 إلى 30 نوفمبر 2026")).toBeVisible();
  await expect(labels.first()).toHaveText("يونيو");
  await expect(history.getByText(NARRATIVE.month.ar)).toBeVisible();
});
