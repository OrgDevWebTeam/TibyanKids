import { test, expect, type Locator, type Page } from "@playwright/test";

// Status at a glance on the dashboard home (#176), on synthetic data: the API answers are mocked.
// Calls the test does not answer get a 404, which every card shows as an error of its own.

const PARENT = {
  token: "e2e-parent-token",
  user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
  family: { id: "f00000000000000000000001" },
};

const LAYLA = "c00000000000000000000001";

const STATUS = {
  status: "success",
  childId: LAYLA,
  from: "2026-12-07",
  to: "2026-12-13",
  activeDays: 5,
  totalDays: 7,
  evidenceStatus: "sufficient",
  domains: [
    { domain: "faith", percentage: 80, previousPercentage: 75, change: 5, trend: "improved" },
    { domain: "quran", percentage: 30, previousPercentage: 0, change: 30, trend: "improved" },
    { domain: "arabic", percentage: 64, previousPercentage: 72, change: -8, trend: "declined" },
    { domain: "character", percentage: 72, previousPercentage: 64, change: 8, trend: "improved" },
    { domain: "future_skills", percentage: 50, previousPercentage: 50, change: 0, trend: "steady" },
  ],
};

/** The parent's API: one child (Layla) with consent, and her status. */
async function mockParent(page: Page, status: unknown) {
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
    if (path === `/api/v1/children/${LAYLA}/status`) return route.fulfill({ json: status });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
}

const START = { en: "Start session", ar: "ابدأ الجلسة" } as const;

/** Signs the synthetic parent in; the dashboard home opens. */
async function openDashboard(page: Page, locale: "en" | "ar" = "en") {
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: START[locale] }).click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/dashboard\\?child=${LAYLA}$`), {
    timeout: 20000,
  });
}

/** The five planets' bars. */
const domains = (card: Locator) => card.getByRole("list");

test("shows the week's days and each domain's bar with its change", async ({ page }) => {
  await mockParent(page, STATUS);
  await openDashboard(page);

  const card = page.getByRole("region", { name: "Status at a glance" });
  await expect(card.getByText("On track this week")).toBeVisible();
  await expect(card.getByText("5 of 7 days active")).toBeVisible();

  // The design's order, then Quran.
  await expect(domains(card).getByRole("meter")).toHaveCount(5);
  const rows = domains(card).getByRole("listitem");
  await expect(rows.nth(0)).toContainText("Manners+8%");
  await expect(rows.nth(1)).toContainText("Arabic−8%");
  await expect(rows.nth(2)).toContainText("StoriesSteady");
  await expect(rows.nth(3)).toContainText("Faith+5%");
  await expect(rows.nth(4)).toContainText("Quran+30%");
  await expect(card.getByRole("meter", { name: "Arabic" })).toHaveAttribute("aria-valuenow", "64");
});

test("a week with little evidence is not on track, and a domain without evidence has an empty bar", async ({
  page,
}) => {
  await mockParent(page, {
    ...STATUS,
    activeDays: 0,
    evidenceStatus: "limited",
    domains: STATUS.domains.map((domain) =>
      domain.domain === "faith"
        ? { domain: "faith", percentage: null, previousPercentage: null, change: null, trend: null }
        : domain,
    ),
  });
  await openDashboard(page);

  const card = page.getByRole("region", { name: "Status at a glance" });
  await expect(card.getByText("Not on track this week")).toBeVisible();
  await expect(card.getByText("0 of 7 days active")).toBeVisible();
  const faith = card.getByRole("meter", { name: "Faith" });
  await expect(faith).toHaveAttribute("aria-valuetext", "Not assessed yet");
  await expect(domains(card).getByRole("listitem").nth(3)).not.toContainText("%");
});

test("in Arabic the card reads from the right", async ({ page }) => {
  await mockParent(page, STATUS);
  await openDashboard(page, "ar");

  const card = page.getByRole("region", { name: "الحالة باختصار" });
  await expect(card.getByText("على المسار هذا الأسبوع")).toBeVisible();
  await expect(card.getByText("5 من 7 أيام نشطة")).toBeVisible();
  await expect(domains(card).getByRole("listitem").nth(0)).toContainText("الأخلاق");
  await expect(domains(card).getByRole("listitem").nth(2)).toContainText("ثابت");
});

test("when the status cannot load, the card says so and the rest of the page stays", async ({
  page,
}) => {
  await mockParent(page, null);
  await page.route(`**/api/v1/children/${LAYLA}/status`, (route) =>
    route.fulfill({ status: 500, json: { message: "Server error" } }),
  );
  await openDashboard(page);

  const card = page.getByRole("region", { name: "Status at a glance" });
  await expect(card.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Today's priorities" })).toBeVisible();
});

test("the sentence is the API's, and the planets' own progress is not on the card", async ({
  page,
}) => {
  const summary = {
    en: "Layla is growing steadily. Manners are shining; Arabic needs a little practice.",
    ar: "Layla: نموّ ثابت. الأكثر تألقًا: الأخلاق، ويفيد قليل من التدريب في العربية.",
  };
  await mockParent(page, { ...STATUS, summary });
  await openDashboard(page);

  const card = page.getByRole("region", { name: "Status at a glance" });
  await expect(card.getByText(summary.en)).toBeVisible();
  await expect(card.getByRole("list")).toHaveCount(1);
  await expect(page.getByText("Progress on the learning planets")).toHaveCount(0);
});
