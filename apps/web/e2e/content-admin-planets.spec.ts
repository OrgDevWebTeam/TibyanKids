import { test, expect, type Page } from "@playwright/test";

// The content admin's Planets Content page (tibyan v2, "content admin" · Planets Content,
// 432-164337), its empty state (432-164370), New planet content (450-189168) and Edit planet
// content (450-189859), with synthetic data: the API answers are mocked. Calls the test does not
// answer get a 404.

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

type Sent = { method: string; path: string; body: unknown };
type Answer = (method: string, path: string) => object | null;

/**
 * Signs the synthetic content admin in and opens Planets Content. Records each list query and each
 * call that changes content; `answer` answers the calls the list does not make.
 */
async function openPlanets(page: Page, list = ITEMS, answer: Answer = () => null) {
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
      const faith = url.searchParams.get("domain") === "faith";
      const items = faith ? list.slice(1) : list;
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
  return { queries, sent };
}

test("lists the published Faith and Manners lessons together", async ({ page }) => {
  const { queries } = await openPlanets(page);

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

test("filters by one planet, and Create planet content opens its page", async ({ page }) => {
  const { queries } = await openPlanets(page);

  await page.getByRole("combobox", { name: "Planet" }).click();
  await expect(page.getByRole("option")).toHaveText(["Faith and Manners", "Faith", "Manners"]);
  await page.getByRole("option", { name: "Faith", exact: true }).click();
  await expect(page).toHaveURL(/type=faith/);
  await expect(page.getByRole("table", { name: "Planets Content" }).getByRole("row")).toHaveCount(
    3,
  );
  expect(queries.at(-1)?.get("domain")).toBe("faith");

  await page.getByRole("link", { name: "Create planet content" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/planets-content\/new$/);
  await expect(page.getByRole("heading", { name: "New planet content", level: 1 })).toBeVisible();
});

test("says no planets are published yet", async ({ page }) => {
  await openPlanets(page, []);

  await expect(page.getByRole("heading", { name: "No planets published yet" })).toBeVisible();
  await expect(
    page.getByText(
      "Faith and Manners planets you create appear here once a Review admin publishes them.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Create planet content" })).toHaveCount(2);
});

test("New planet content asks for the category, then saves the lesson on it", async ({ page }) => {
  const { sent } = await openPlanets(page, ITEMS, (method, path) =>
    method === "POST" && path === "/api/v1/content"
      ? { content: { _id: "n1", updatedAt: "2026-12-19T10:00:00.000Z" } }
      : null,
  );
  await page.getByRole("link", { name: "Create planet content" }).first().click();

  await expect(page.getByRole("button", { name: "Send to review" }).first()).toBeDisabled();
  await page.getByRole("button", { name: "Save draft" }).first().click();
  await expect(page.getByText("Choose Faith or Manners.", { exact: true })).toBeVisible();
  expect(sent).toHaveLength(0);

  await page.getByRole("textbox", { name: "Title", exact: true }).fill("Synthetic new lesson");
  await page.getByText("How to behave with others in daily life").click();
  await expect(page.getByRole("heading", { name: "Manners", level: 2 })).toBeVisible();
  await page.getByRole("button", { name: "Save draft" }).first().click();

  await expect(page.getByText(/Saved \d/)).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(sent[0]?.body).toMatchObject({ type: "lesson", domain: "character" });
  // Once saved, the planet stays
  await expect(page.getByRole("radio", { name: /^Faith/ })).toBeDisabled();
});

/** A published Manners lesson with everything filled in. */
const LESSON = {
  _id: "p0",
  code: "CP-0014",
  title: "Synthetic kind words",
  type: "lesson",
  domain: "character",
  ageBand: "6-8",
  level: "beginner",
  status: "published",
  publishedAt: "2026-12-02T10:00:00.000Z",
  updatedAt: "2026-12-02T10:00:00.000Z",
  arabic: { title: "كلمات تجريبية" },
  manners: {
    place: "home",
    situation: { en: "A synthetic moment.", ar: "موقف تجريبي." },
    goodManner: { en: "A synthetic good way.", ar: "خلق تجريبي." },
  },
  material: null,
  video: null,
};

function editAnswers(versions: { status: string }[]): Answer {
  return (method, path) => {
    if (method === "GET" && path === "/api/v1/content/p0") return { content: LESSON };
    if (path === "/api/v1/content/p0/versions") return { versions };
    if (path === "/api/v1/content/p0/new-version") return { content: { _id: "v2" } };
    if (path === "/api/v1/content/v2") {
      return { content: { _id: "v2", updatedAt: "2026-12-19T10:00:00.000Z" } };
    }
    if (path === "/api/v1/content/v2/submit-review") return { content: { _id: "v2" } };
    return null;
  };
}

test("Edit planet content sends the changes to review as a new version", async ({ page }) => {
  const { sent } = await openPlanets(page, ITEMS, editAnswers([{ status: "published" }]));
  await page.getByRole("link", { name: "Edit Synthetic planet lesson 0" }).first().click();

  await expect(page).toHaveURL(/\/en\/admin\/planets-content\/edit$/);
  await expect(page.getByRole("heading", { name: "Synthetic kind words", level: 1 })).toBeVisible();
  await expect(page.getByText("CP-0014 · published 2 Dec · Manners planet")).toBeVisible();
  await expect(page.getByText("Children still see the published version")).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Manners/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /^Faith/ })).toBeDisabled();

  await page.getByRole("textbox", { name: "Title", exact: true }).fill("Synthetic kinder words");
  await page.getByRole("button", { name: "Send to review" }).first().click();

  await expect(page).toHaveURL(/\/en\/admin\/planets-content$/);
  expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual([
    "POST /api/v1/content/p0/new-version",
    "PATCH /api/v1/content/v2",
    "PATCH /api/v1/content/v2/submit-review",
  ]);
  expect(sent[1]?.body).toMatchObject({ title: "Synthetic kinder words", domain: "character" });
});

test("Edit planet content waits for a version already in review", async ({ page }) => {
  const { sent } = await openPlanets(
    page,
    ITEMS,
    editAnswers([{ status: "published" }, { status: "in_review" }]),
  );
  await page.getByRole("link", { name: "Edit Synthetic planet lesson 0" }).first().click();

  await expect(
    page.getByText("A newer version of this content is already in Drafts or In review."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Send to review" }).first()).toBeDisabled();

  await page.getByRole("button", { name: "Discard changes" }).first().click();
  await expect(page).toHaveURL(/\/en\/admin\/planets-content$/);
  expect(sent).toHaveLength(0);
});
