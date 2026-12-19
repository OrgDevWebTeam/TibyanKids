import { test, expect, type Page } from "@playwright/test";

// The content admin's Drafts page (tibyan v2, "content admin" · 13 · Drafts, 434-165388), its empty
// state (434-166591), "Delete this draft?" (434-166010) and Continue editing, with synthetic data:
// the API answers are mocked. Calls the test does not answer get a 404.

const CONTENT_ADMIN = {
  token: "e2e-content-admin-token",
  user: { id: "e2e-content-0001", role: "content_admin", name: "Huda" },
};

const draft = (index: number, extra: Record<string, unknown>) => ({
  _id: `d${index}`,
  code: `CW-0${String(150 - index)}`,
  title: `Synthetic draft ${index}`,
  type: "task",
  domain: "character",
  pillars: ["character"],
  ageBand: "6-8",
  level: "beginner",
  status: "draft",
  updatedAt: "2026-11-28T10:00:00.000Z",
  story: null,
  ...extra,
});

const ITEMS = [
  draft(0, { type: "story", title: "The synthetic lantern", domain: "future_skills" }),
  draft(1, { story: { id: "d0", title: "The synthetic lantern", after: true } }),
  draft(2, { title: "Synthetic manners lesson", type: "lesson" }),
];

type Sent = { method: string; path: string };

/** Signs the synthetic content admin in and opens Drafts; records list queries and deletes. */
async function openDrafts(page: Page, list = ITEMS) {
  const queries: URLSearchParams[] = [];
  const sent: Sent[] = [];
  let items = list;
  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.pathname === "/api/v1/auth/login") {
      return route.fulfill({ json: { status: "success", ...CONTENT_ADMIN } });
    }
    if (url.pathname === "/api/v1/notifications") {
      return route.fulfill({
        json: { status: "success", unread: 0, next: null, notifications: [] },
      });
    }
    if (method === "DELETE" && url.pathname === "/api/v1/content/d0/draft") {
      sent.push({ method, path: url.pathname });
      // The story goes with its draft mission
      items = items.filter((item) => item._id !== "d0" && item._id !== "d1");
      return route.fulfill({ json: { status: "success", deleted: ["d0", "d1"] } });
    }
    if (url.pathname === "/api/v1/content") {
      queries.push(url.searchParams);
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
  await page.getByRole("link", { name: "Drafts" }).first().click();
  await expect(page).toHaveURL(/\/en\/admin\/drafts$/);
  return { queries, sent };
}

test.describe("content admin Drafts", () => {
  test("lists my drafts with Ola's columns and two filters", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { queries } = await openDrafts(page);
    await expect(page.getByRole("heading", { level: 1, name: "Drafts" })).toBeVisible();
    const table = page.getByRole("table", { name: "Drafts" });
    await expect(table.getByRole("row")).toHaveCount(4);
    await expect(table.getByRole("columnheader")).toHaveText([
      "Title",
      "Type",
      "Last edited",
      "Edit",
    ]);
    await expect(table.getByText("CW-0149 · Story: The synthetic lantern")).toBeVisible();
    await expect(table.getByText("28 Nov").first()).toBeVisible();
    await expect(page.getByText("Content type", { exact: true })).toBeVisible();
    await expect(page.getByText("Competency", { exact: true })).toHaveCount(0);

    const asked = queries.at(-1);
    expect(asked?.get("status")).toBe("draft");
    expect(asked?.get("mine")).toBe("true");
  });

  test("deletes a story draft with its mission after asking", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { sent } = await openDrafts(page);
    const table = page.getByRole("table", { name: "Drafts" });
    await table.getByRole("button", { name: "Delete The synthetic lantern" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete this draft?" });
    await expect(dialog).toContainText(
      "“The synthetic lantern” and its files are removed. You can't undo this.",
    );
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    expect(sent).toEqual([]);

    await table.getByRole("button", { name: "Delete The synthetic lantern" }).click();
    await dialog.getByRole("button", { name: "Delete draft" }).click();
    await expect(dialog).toBeHidden();
    await expect(table.getByRole("row")).toHaveCount(2);
    expect(sent).toEqual([{ method: "DELETE", path: "/api/v1/content/d0/draft" }]);
  });

  test("shows Ola's empty state with the filters greyed out", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openDrafts(page, []);
    await expect(page.getByRole("heading", { name: "No drafts" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Add content" })).toBeVisible();
    await expect(page.getByRole("searchbox")).toBeDisabled();
    await expect(page.getByRole("combobox", { name: "Content type" })).toBeDisabled();
  });

  test("Continue editing opens a story in Building a Story and a lesson in Add content", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openDrafts(page);
    const table = page.getByRole("table", { name: "Drafts" });
    await table.getByRole("link", { name: "Continue editing The synthetic lantern" }).click();
    await expect(page).toHaveURL(/\/en\/admin\/building-a-story$/);
    // The mocked API has no such story: the page says so and links back
    await expect(page.getByText("This draft couldn't be opened.")).toBeVisible();
    await page.getByRole("link", { name: "Drafts" }).last().click();

    await table.getByRole("link", { name: "Continue editing Synthetic manners lesson" }).click();
    await expect(page).toHaveURL(/\/en\/admin\/content\/new$/);
  });

  test("shows cards on phones", async ({ page }) => {
    await openDrafts(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("button", { name: "Filters" })).toBeVisible();
    await expect(
      page.getByRole("listitem").filter({ hasText: "Synthetic manners lesson" }),
    ).toContainText("Manners · 28 Nov");
  });
});
