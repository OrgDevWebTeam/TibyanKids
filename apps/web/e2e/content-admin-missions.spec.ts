import { test, expect, type Page } from "@playwright/test";

// The content admin's Missions page (tibyan v2, "content admin" · Missions, 432-165028), with
// synthetic data: the API answers are mocked. Calls the test does not answer get a 404.

const CONTENT_ADMIN = {
  token: "e2e-content-admin-token",
  user: { id: "e2e-content-0001", role: "content_admin", name: "Huda" },
};

const mission = (index: number, extra: Record<string, unknown>) => ({
  _id: `m${index}`,
  code: `CW-0${String(140 - index)}`,
  title: `Synthetic mission ${index}`,
  type: "task",
  domain: "character",
  pillars: ["character", "faith"],
  ageBand: "9-11",
  level: "beginner",
  status: "published",
  updatedAt: "2026-12-02T10:00:00.000Z",
  taskDate: null,
  daily: false,
  story: null,
  ...extra,
});

const STORY = { id: "s1", title: "The synthetic dinner table" };
const ITEMS = [
  mission(0, { story: { ...STORY, after: true } }),
  mission(1, { taskDate: "2026-12-03", story: { ...STORY, after: false } }),
  mission(2, { domain: "quran", pillars: ["quran"], taskDate: "2026-11-26", daily: true }),
  mission(3, { domain: "future_skills", pillars: [] }),
];

/** Signs the synthetic content admin in, opens Missions, and records each list query. */
async function openMissions(page: Page) {
  const queries: URLSearchParams[] = [];
  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/v1/auth/login") {
      return route.fulfill({ json: { status: "success", ...CONTENT_ADMIN } });
    }
    if (url.pathname === "/api/v1/notifications") {
      return route.fulfill({
        json: { status: "success", unread: 0, next: null, notifications: [] },
      });
    }
    if (url.pathname === "/api/v1/content") {
      queries.push(url.searchParams);
      const quran = url.searchParams.get("domain") === "quran";
      const items = quran ? ITEMS.slice(2, 3) : ITEMS;
      return route.fulfill({
        json: { status: "success", items, total: items.length, pages: 1 },
      });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-content");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/content$/);
  await page.getByRole("link", { name: "Missions" }).first().click();
  await expect(page).toHaveURL(/\/en\/admin\/missions$/);
  return queries;
}

test("lists the missions with their story, planet, competencies and day", async ({ page }) => {
  const queries = await openMissions(page);

  await expect(page.getByRole("heading", { name: "Missions", level: 1 })).toBeVisible();
  const table = page.getByRole("table", { name: "Missions" });
  await expect(table.getByRole("row")).toHaveCount(5);
  const row = (index: number) => table.getByRole("row").nth(index + 1);

  await expect(row(0)).toContainText("CW-0140 · Story: The synthetic dinner table");
  await expect(row(0)).toContainText("Manners");
  await expect(row(0)).toContainText("Faith");
  await expect(row(0)).toContainText("After the story");
  await expect(row(1)).toContainText("Thu, 3 Dec");
  await expect(row(2)).toContainText("Quran");
  await expect(row(2)).toContainText("Daily from 26 Nov");
  await expect(row(3)).toContainText("—");

  const last = queries.at(-1);
  expect(last?.get("type")).toBe("task");
  expect(last?.get("status")).toBe("published");
  expect(last?.has("domain")).toBe(false);
});

test("filters by planet, and a story mission's Edit opens its story", async ({ page }) => {
  const queries = await openMissions(page);

  await page.getByRole("combobox", { name: "Planet" }).click();
  await expect(page.getByRole("option")).toHaveText([
    "All planets",
    "Faith",
    "Manners",
    "Quran",
    "Arabic",
  ]);
  await page.getByRole("option", { name: "Quran" }).click();
  await expect(page).toHaveURL(/type=quran/);
  await expect(page.getByRole("table", { name: "Missions" }).getByRole("row")).toHaveCount(2);
  expect(queries.at(-1)?.get("domain")).toBe("quran");

  await page.getByRole("button", { name: "Clear filters" }).first().click();
  await page.getByRole("link", { name: "Edit Synthetic mission 0" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/content\/edit$/);
});

test("Add mission opens Add content with Task picked", async ({ page }) => {
  await openMissions(page);

  await page.getByRole("link", { name: "Add mission" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/content\/new$/);
  await expect(page.getByRole("heading", { name: "Mission details" })).toBeVisible();
});
