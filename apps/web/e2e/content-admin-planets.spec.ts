import { test, expect, type Page } from "@playwright/test";

// The content admin's Planets Content page (tibyan v2, "content admin" · Planets Content,
// 432-164337), with synthetic data: the API answers are mocked. Calls the test does not answer get
// a 404.

const CONTENT_ADMIN = {
  token: "e2e-content-admin-token",
  user: { id: "e2e-content-0001", role: "content_admin", name: "Huda" },
};

const ITEMS = Array.from({ length: 3 }, (_, index) => ({
  _id: `p${index}`,
  code: `CW-0${String(130 - index)}`,
  title: `Synthetic planet lesson ${index}`,
  type: "lesson",
  domain: index === 0 ? "character" : "faith",
  ageBand: "9-11",
  level: "intermediate",
  status: "published",
  updatedAt: "2026-12-02T10:00:00.000Z",
}));

/** Signs the synthetic content admin in, opens Planets Content, and records each list query. */
async function openPlanets(page: Page) {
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
      const faith = url.searchParams.get("domain") === "faith";
      const items = faith ? ITEMS.slice(1) : ITEMS;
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
  await page.getByRole("link", { name: "Planets Content" }).first().click();
  await expect(page).toHaveURL(/\/en\/admin\/planets-content$/);
  return queries;
}

test("lists the published Faith and Manners lessons together", async ({ page }) => {
  const queries = await openPlanets(page);

  await expect(page.getByRole("heading", { name: "Planets Content", level: 1 })).toBeVisible();
  const table = page.getByRole("table", { name: "Planets Content" });
  await expect(table.getByRole("row")).toHaveCount(4);
  await expect(table.getByRole("columnheader", { name: "Planet" })).toBeVisible();
  await expect(table.getByText("Manners")).toBeVisible();
  await expect(table.getByText("CW-0130")).toBeVisible();

  const last = queries.at(-1);
  expect(last?.get("status")).toBe("published");
  expect(last?.get("type")).toBe("lesson");
  expect(last?.get("domains")).toBe("faith,character");
});

test("filters by one planet, and Create planet content opens Add content", async ({ page }) => {
  const queries = await openPlanets(page);

  await page.getByRole("combobox", { name: "Planet" }).click();
  await expect(page.getByRole("option")).toHaveText(["Faith and Manners", "Faith", "Manners"]);
  await page.getByRole("option", { name: "Faith", exact: true }).click();
  await expect(page).toHaveURL(/type=faith/);
  await expect(page.getByRole("table", { name: "Planets Content" }).getByRole("row")).toHaveCount(
    3,
  );
  expect(queries.at(-1)?.get("domain")).toBe("faith");

  await page.getByRole("link", { name: "Create planet content" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/content\/new$/);
});
