import { test, expect, type Page } from "@playwright/test";

// The content admin's Missions page (tibyan v2, "content admin" · Missions, 432-165028), its empty
// state (432-165061), tablet columns (441-215476) and Edit mission (438-179819), with synthetic
// data: the API answers are mocked. Calls the test does not answer get a 404.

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

type Sent = { method: string; path: string; body: unknown };
type Answer = (method: string, path: string) => object | null;

/**
 * Signs the synthetic content admin in and opens Missions. Records each list query and each call
 * that changes content; `answer` answers the calls the list does not make.
 */
async function openMissions(page: Page, list = ITEMS, answer: Answer = () => null) {
  const queries: URLSearchParams[] = [];
  const sent: Sent[] = [];
  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (method !== "GET" && url.pathname !== "/api/v1/auth/login") {
      sent.push({ method, path: url.pathname, body: route.request().postDataJSON() as unknown });
    }
    const own = answer(method, url.pathname);
    if (own) return route.fulfill({ json: { status: "success", ...own } });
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
      const items = quran ? list.slice(2, 3) : list;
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
  return { queries, sent };
}

test("lists the missions with their story, planet, competencies and day", async ({ page }) => {
  const { queries } = await openMissions(page);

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
  const { queries } = await openMissions(page);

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

test("says no missions are published yet", async ({ page }) => {
  await openMissions(page, []);

  await expect(page.getByRole("heading", { name: "No missions published yet" })).toBeVisible();
  await expect(
    page.getByText("Add a mission. It appears here once a Review admin publishes it."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Add mission" })).toHaveCount(2);
});

test("on tablets the Age column hides and Competency stays", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openMissions(page);

  const table = page.getByRole("table", { name: "Missions" });
  await expect(table.getByRole("columnheader", { name: "Competency" })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: "Age", exact: true })).toBeHidden();
});

test("Edit mission sends the changes to review as a new version", async ({ page }) => {
  const { sent } = await openMissions(page, ITEMS, (method, path) => {
    if (method === "GET" && path === "/api/v1/content/m2") {
      return {
        content: {
          ...ITEMS[2],
          taskText: "Read a synthetic surah.",
          arabic: { title: "مهمة تجريبية", taskText: "اقرأ سورة تجريبية." },
          publishedAt: "2026-12-01T10:00:00.000Z",
        },
      };
    }
    if (path === "/api/v1/content/m2/versions") return { versions: [{ status: "published" }] };
    if (path === "/api/v1/content/m2/new-version") return { content: { _id: "v2" } };
    if (path === "/api/v1/content/v2") {
      return { content: { _id: "v2", updatedAt: "2026-12-19T10:00:00.000Z" } };
    }
    if (path === "/api/v1/content/v2/submit-review") return { content: { _id: "v2" } };
    return null;
  });
  await page.getByRole("link", { name: "Edit Synthetic mission 2" }).click();

  await expect(page).toHaveURL(/\/en\/admin\/missions\/edit$/);
  await expect(page.getByRole("heading", { name: "Edit mission", level: 1 })).toBeVisible();
  await expect(page.getByText("CW-0138 · published 1 Dec")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Mission title" })).toHaveValue(
    "Synthetic mission 2",
  );
  await expect(page.getByRole("button", { name: "Quran" })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("textbox", { name: "Mission title" }).fill("Synthetic mission 2b");
  await page.getByRole("button", { name: "Send to review" }).first().click();

  await expect(page).toHaveURL(/\/en\/admin\/missions$/);
  expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual([
    "POST /api/v1/content/m2/new-version",
    "PATCH /api/v1/content/v2",
    "PATCH /api/v1/content/v2/submit-review",
  ]);
  expect(sent[1]?.body).toMatchObject({ title: "Synthetic mission 2b", domain: "quran" });
});
