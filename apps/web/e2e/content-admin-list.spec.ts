import { test, expect, type Page } from "@playwright/test";

// The content admin's Content page (tibyan v2, "content admin" · Content dashboard and its states,
// "17 · Admin filter states"), with synthetic data: the API answers are mocked. Calls the test does
// not answer get a 404.

const CONTENT_ADMIN = {
  token: "e2e-content-admin-token",
  user: { id: "e2e-content-0001", role: "content_admin", name: "Huda" },
};

const ITEMS = Array.from({ length: 8 }, (_, index) => ({
  _id: `c${index}`,
  code: `CW-0${String(120 - index)}`,
  title: index === 0 ? "The sparrow and the well" : `Synthetic lesson ${index}`,
  type: index === 0 ? "story" : "lesson",
  domain: "character",
  ageBand: "6-8",
  level: "beginner",
  status: "published",
  updatedAt: "2026-11-29T10:00:00.000Z",
}));

type Answer = "list" | "empty" | "fail";

/** Signs the synthetic content admin in; the list answers as asked and records each query. */
async function signIn(page: Page, answer: Answer = "list") {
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
      if (answer === "fail") return route.fulfill({ status: 500, json: { message: "Down" } });
      const filtered = url.searchParams.has("type");
      const none = answer === "empty" || url.searchParams.get("search") === "zzz";
      const items = none ? [] : filtered ? ITEMS.slice(0, 1) : ITEMS;
      const total = none ? 0 : filtered ? 1 : 24;
      return route.fulfill({
        json: { status: "success", items, total, pages: Math.ceil(total / 8) },
      });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-content");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/content$/);
  return queries;
}

test("lists the published content with codes and pages", async ({ page }) => {
  const queries = await signIn(page);

  const table = page.getByRole("table", { name: "Content" });
  await expect(table.getByRole("row")).toHaveCount(9);
  await expect(table.getByText("The sparrow and the well")).toBeVisible();
  await expect(table.getByText("CW-0120")).toBeVisible();
  await expect(table.getByText("29 Nov").first()).toBeVisible();
  await expect(page.getByText("Showing 1–8 of 24")).toBeVisible();
  expect(queries.at(-1)?.get("status")).toBe("published");

  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByText("Showing 9–16 of 24")).toBeVisible();
});

test("filters by type, counts them, and clears them", async ({ page }) => {
  await signIn(page);

  await page.getByRole("combobox", { name: "Content type" }).click();
  await page.getByRole("option", { name: "Story" }).click();
  await expect(page).toHaveURL(/type=story/);
  await expect(page.getByText("1 filter on · 1 result")).toBeVisible();

  await page.getByRole("button", { name: "Clear filters" }).first().click();
  await expect(page).toHaveURL(/\/en\/admin\/content$/);
  await expect(page.getByText("Showing 1–8 of 24")).toBeVisible();
});

test("says so when a search finds nothing", async ({ page }) => {
  await signIn(page);

  await page.getByRole("searchbox", { name: "Search" }).fill("zzz");
  await expect(page.getByText("No content matches these filters")).toBeVisible();
});

test("shows the empty state when nothing is published", async ({ page }) => {
  await signIn(page, "empty");
  await expect(page.getByText("Nothing published yet")).toBeVisible();
});

test("shows the error with Try again when the list fails", async ({ page }) => {
  await signIn(page, "fail");
  await expect(page.getByText("We couldn’t load content")).toBeVisible();
  await expect(page.getByText("Nothing to show until the list loads.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("phones get cards and a filter sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);

  await expect(page.getByRole("listitem").filter({ hasText: "CW-0120" })).toBeVisible();
  await page.getByRole("button", { name: "Filters" }).click();
  const sheet = page.getByRole("dialog", { name: "Filters" });
  await sheet.getByRole("button", { name: "Story" }).click();
  await sheet.getByRole("button", { name: "Show 1 result" }).click();
  await expect(page).toHaveURL(/type=story/);
  await expect(page.getByRole("button", { name: "Filters · 1" })).toBeVisible();
});
