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
});

// 8 weeks from Monday 12 Oct 2026 (week 42) to Sunday 6 Dec 2026 (week 49). Arabic starts in
// week 3, and Faith has no evidence in weeks 4 and 5: a gap in its line.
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

/** The parent's API: one child (Layla) with consent, and her Growth Map. */
async function mockParent(page: Page, growth: unknown) {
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
    if (path === `/api/v1/children/${LAYLA}/growth`) return route.fulfill({ json: growth });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
}

const TEXT = {
  en: {
    start: "Start session",
    dashboard: "Parent dashboard",
    tab: "Child growth",
  },
  ar: { start: "ابدأ الجلسة", dashboard: "لوحة الأهل", tab: "نموّ الطفل" },
} as const;

/** Signs the synthetic parent in, then opens Child growth. */
async function openGrowth(page: Page, locale: "en" | "ar" = "en") {
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: TEXT[locale].start }).click();
  await page.getByRole("link", { name: TEXT[locale].dashboard }).click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/dashboard$`), { timeout: 20000 });
  await page.getByRole("link", { name: TEXT[locale].tab }).click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/dashboard/growth$`), { timeout: 20000 });
}

test("draws 8 weeks of growth, one line per domain, with a gap where a week has no evidence", async ({
  page,
}) => {
  await mockParent(page, { ...GROWTH, history: HISTORY });
  await openGrowth(page);

  const history = page.getByRole("region", { name: "Growth history" });
  await expect(history).toBeVisible();
  await expect(history.getByLabel("From")).toHaveValue("12 Oct 2026");
  await expect(history.getByLabel("To")).toHaveValue("6 Dec 2026");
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
  // Faith breaks in weeks 4 and 5: two pieces of line. Arabic starts in week 3: one piece.
  await expect(chart.locator('polyline[data-domain="faith"]')).toHaveCount(2);
  await expect(chart.locator('polyline[data-domain="arabic"]')).toHaveCount(1);
  await expect(chart.locator('polyline[data-domain="character"]')).toHaveCount(1);

  // The same numbers for screen readers, and "not assessed" is never a low level.
  const table = page.getByRole("table", { name: "Growth history, week by week" });
  const first = table.getByRole("row", { name: /W42/ });
  await expect(first.getByRole("cell")).toHaveText([
    "Emerging, level 1 of 5",
    "Not assessed yet",
    "Emerging, level 0 of 5",
    "Growing, level 2 of 5",
  ]);
  await expect(table.getByRole("row", { name: /W45/ }).getByRole("cell").nth(3)).toHaveText(
    "Not assessed yet",
  );

  // Each card's weekly bars: Arabic has no level in its first two weeks.
  const arabic = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "Arabic" }) });
  const bars = arabic.getByTestId("weekly-bars").locator("span");
  await expect(bars).toHaveCount(8);
  await expect(bars.nth(0)).toHaveAttribute("data-level", "none");
  await expect(bars.nth(7)).toHaveAttribute("data-level", "3");

  // The API keeps weeks only: Week is on, Month and Year wait for it.
  const span = page.getByRole("group", { name: "Time span" });
  await expect(span.getByRole("button", { name: "Week" })).toHaveAttribute("aria-pressed", "true");
  await expect(span.getByRole("button", { name: "Month, coming soon" })).toBeDisabled();
  await expect(span.getByRole("button", { name: "Year, coming soon" })).toBeDisabled();
});

test("without a history, the page keeps the domain cards only", async ({ page }) => {
  await mockParent(page, GROWTH);
  await openGrowth(page);

  await expect(page.getByRole("heading", { name: "Manners" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Growth history" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Time span" })).toHaveCount(0);
  await expect(page.getByTestId("weekly-bars")).toHaveCount(0);
});

test("in the dark theme each domain takes the design's dark colours", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await mockParent(page, { ...GROWTH, history: HISTORY });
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
  await mockParent(page, { ...GROWTH, history: HISTORY });
  await openGrowth(page, "ar");

  const history = page.getByRole("region", { name: "سجلّ النمو" });
  await expect(history.getByText("8 أسابيع: من 12 أكتوبر 2026 إلى 6 ديسمبر 2026")).toBeVisible();
  const labels = page.getByTestId("growth-chart").locator("li");
  await expect(labels.first()).toHaveText("أ42");
  const oldest = await labels.first().boundingBox();
  const newest = await labels.last().boundingBox();
  expect(oldest && newest && oldest.x > newest.x).toBe(true);
  await expect(page.getByRole("button", { name: "شهر، قريبًا" })).toBeDisabled();
});
