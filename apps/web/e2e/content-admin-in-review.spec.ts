import { test, expect, type Page } from "@playwright/test";

// The content admin's In review page (tibyan v2, "content admin" · In review, 434-166809), its
// Rejected tab (434-167526), empty state (434-168030) and phone cards (574-219142), with synthetic
// data: the API answers are mocked. Calls the test does not answer get a 404.

const CONTENT_ADMIN = {
  token: "e2e-content-admin-token",
  user: { id: "e2e-content-0001", role: "content_admin", name: "Huda" },
};

const sent = (index: number, extra: Record<string, unknown>) => ({
  _id: `s${index}`,
  code: `CW-0${String(150 - index)}`,
  title: `Synthetic item ${index}`,
  type: "task",
  domain: "character",
  pillars: ["character"],
  ageBand: "6-8",
  level: "beginner",
  status: "in_review",
  submittedAt: "2026-12-03T10:00:00.000Z",
  updatedAt: "2026-12-03T10:00:00.000Z",
  story: null,
  rejection: null,
  ...extra,
});

const ITEMS = [
  sent(0, { title: "Synthetic faith lesson", type: "lesson", domain: "faith" }),
  sent(1, { status: "approved", story: { id: "st1", title: "A synthetic story", after: true } }),
  sent(2, {
    title: "Synthetic honesty challenge",
    type: "lesson",
    status: "rejected",
    rejection: {
      notes: ["Ask it so the child has to think."],
      by: { id: "r1", name: "Synthetic Reviewer" },
      at: "2026-12-10T10:00:00.000Z",
    },
  }),
];
const COUNTS = { all: 3, in_review: 1, approved: 1, rejected: 1 };

/** Signs the synthetic content admin in and opens In review; records the list's queries. */
async function openInReview(page: Page, list = ITEMS, counts = COUNTS) {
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
    if (url.pathname === "/api/v1/content/sent") {
      queries.push(url.searchParams);
      const tab = url.searchParams.get("tab");
      const items = tab ? list.filter((item) => item.status === tab) : list;
      return route.fulfill({
        json: { status: "success", items, total: items.length, pages: 1, counts },
      });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-content");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/content$/);
  await page.getByRole("link", { name: "In review" }).first().click();
  await expect(page).toHaveURL(/\/en\/admin\/in-review$/);
  return { queries };
}

test.describe("content admin In review", () => {
  test("lists what I sent with Ola's columns, status and tab counts", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openInReview(page);
    await expect(page.getByRole("heading", { level: 1, name: "In review" })).toBeVisible();
    const tabs = page.getByRole("group", { name: "Review status" });
    await expect(tabs.getByRole("button")).toHaveText([
      "All · 3",
      "In review · 1",
      "Approved · 1",
      "Rejected · 1",
    ]);
    const table = page.getByRole("table", { name: "In review" });
    await expect(table.getByRole("columnheader")).toHaveText([
      "Title",
      "Type",
      "Submitted",
      "Status",
      "Edit",
    ]);
    await expect(table.getByText("CW-0149 · Story: A synthetic story")).toBeVisible();
    await expect(table.getByText("Approved", { exact: true })).toBeVisible();
    await expect(table.getByText("Rejected by Synthetic Reviewer · 10 Dec")).toBeVisible();
    await expect(table.getByText("Ask it so the child has to think.")).toBeVisible();
    // What waits for a reviewer has nothing to open; rejected content opens in its form
    await expect(
      table.getByRole("button", { name: "Open Synthetic faith lesson" }),
    ).toHaveAttribute("aria-disabled", "true");
    await table.getByRole("link", { name: "Edit and resend Synthetic honesty challenge" }).click();
    await expect(page).toHaveURL(/\/en\/admin\/content\/new$/);
  });

  test("asks for a tab, and keeps it in the address", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { queries } = await openInReview(page);
    await page.getByRole("button", { name: "Rejected · 1" }).click();
    await expect(page).toHaveURL(/tab=rejected/);
    await expect(page.getByRole("button", { name: "Rejected · 1" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("table", { name: "In review" }).getByRole("row")).toHaveCount(3);
    expect(queries.at(-1)?.get("tab")).toBe("rejected");
  });

  test("shows Ola's empty state with the filters greyed out", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openInReview(page, [], { all: 0, in_review: 0, approved: 0, rejected: 0 });
    await expect(page.getByText("Nothing sent to review yet")).toBeVisible();
    await expect(page.getByRole("searchbox")).toBeDisabled();
    await expect(page.getByRole("button", { name: "All · 0" })).toBeVisible();
    await page.getByRole("link", { name: "Open drafts" }).click();
    await expect(page).toHaveURL(/\/en\/admin\/drafts$/);
  });

  test("shows cards with Open and the rejection under its card on phones", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openInReview(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const cards = page.getByRole("listitem").filter({ hasText: "Synthetic honesty challenge" });
    await expect(
      cards.getByRole("link", { name: "Open Synthetic honesty challenge" }),
    ).toBeVisible();
    await expect(
      cards.getByRole("link", { name: "Edit and resend Synthetic honesty challenge" }),
    ).toBeVisible();
    await expect(page.getByRole("table", { name: "In review" })).toBeHidden();
  });
});
