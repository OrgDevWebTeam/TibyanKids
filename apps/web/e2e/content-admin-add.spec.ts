import { test, expect, type Page } from "@playwright/test";

// The content admin's Add content page (tibyan v2, "content admin" · Add content), Mission form,
// with synthetic data: the API answers are mocked. Calls the test does not answer get a 404.

const CONTENT_ADMIN = {
  token: "e2e-content-admin-token",
  user: { id: "e2e-content-0001", role: "content_admin", name: "Huda" },
};

type Call = { method: string; path: string; body: Record<string, unknown> | null };

/** Signs the synthetic content admin in and opens Add content; records each content call. */
async function openAddContent(page: Page) {
  const calls: Call[] = [];
  await page.route("**/api/v1/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === "/api/v1/auth/login") {
      return route.fulfill({ json: { status: "success", ...CONTENT_ADMIN } });
    }
    if (url.pathname === "/api/v1/notifications") {
      return route.fulfill({
        json: { status: "success", unread: 0, next: null, notifications: [] },
      });
    }
    if (url.pathname === "/api/v1/content" && request.method() === "GET") {
      return route.fulfill({ json: { status: "success", items: [], total: 0, pages: 0 } });
    }
    if (url.pathname.startsWith("/api/v1/content")) {
      calls.push({
        method: request.method(),
        path: url.pathname,
        body: request.postDataJSON() as Record<string, unknown> | null,
      });
      return route.fulfill({
        status: request.method() === "POST" ? 201 : 200,
        json: {
          status: "success",
          content: { _id: "m1", status: "draft", updatedAt: "2026-12-19T10:05:00.000Z" },
        },
      });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-content");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/content$/);
  await page.getByRole("link", { name: "Add content" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/content\/new$/);
  return calls;
}

async function chooseMission(page: Page) {
  await page.getByRole("combobox", { name: "Content type" }).click();
  await page.getByRole("option", { name: "Task" }).click();
}

test("waits for a type, then shows the Mission form", async ({ page }) => {
  await openAddContent(page);

  await expect(page.getByRole("heading", { name: "Add content", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send to review" })).toBeDisabled();
  await chooseMission(page);

  await expect(page.getByRole("heading", { name: "Mission details" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "عنوان المهمة" })).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("combobox", { name: "Age band" })).toHaveText("6–8");
  await expect(page.getByRole("switch", { name: "Daily mission" })).toBeChecked();
  await expect(page.getByText("Start date")).toBeVisible();
  await page.getByRole("switch", { name: "Daily mission" }).click();
  await expect(page.getByText("Day and date")).toBeVisible();
});

test("lists what is missing, as in the design's error frame", async ({ page }) => {
  const calls = await openAddContent(page);
  await chooseMission(page);

  await page.getByRole("textbox", { name: "Mission title" }).fill("Smile at a neighbour");
  await page.getByRole("textbox", { name: "What the child should do" }).fill("Say salam.");
  await page.getByRole("textbox", { name: "ما يجب أن يفعله الطفل" }).fill("سلّم على جارك.");
  await page.getByRole("button", { name: "Send to review" }).click();

  const banner = page.getByRole("alert");
  await expect(banner).toContainText("Fix 3 things before you send this to review");
  await expect(banner).toContainText("Arabic title, planet, and day and date.");
  await expect(page.getByText("أضف العنوان بالعربية.")).toBeVisible();
  await expect(page.getByText("Choose the planet where the mission appears.")).toBeVisible();
  expect(calls).toEqual([]);
});

test("saves a draft, then sends the whole mission to review", async ({ page }) => {
  const calls = await openAddContent(page);
  await chooseMission(page);

  await page.getByRole("textbox", { name: "Mission title" }).fill("Smile at a neighbour");
  await page.getByRole("combobox", { name: "Planet" }).click();
  await page.getByRole("option", { name: "Manners" }).click();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(/Saved \d/)).toBeVisible();
  expect(calls[0]).toMatchObject({
    method: "POST",
    path: "/api/v1/content",
    body: { type: "task", domain: "character", pillars: ["character"], daily: true },
  });

  await page.getByRole("textbox", { name: "What the child should do" }).fill("Say salam.");
  await page.getByRole("textbox", { name: "عنوان المهمة" }).fill("ابتسم لجارك");
  await page.getByRole("textbox", { name: "ما يجب أن يفعله الطفل" }).fill("سلّم على جارك.");
  await page.getByRole("button", { name: "Manners" }).click();
  await page.getByRole("button", { name: "Start date" }).click();
  await page.getByRole("button", { name: "Next month" }).click();
  await page.getByRole("button", { name: / 15 / }).click();
  await page.getByRole("button", { name: "Send to review" }).click();

  await expect(page).toHaveURL(/\/en\/admin\/content$/);
  expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
    "POST /api/v1/content",
    "PATCH /api/v1/content/m1",
    "PATCH /api/v1/content/m1/submit-review",
  ]);
  expect(calls[1]?.body).toMatchObject({
    arabic: { title: "ابتسم لجارك", taskText: "سلّم على جارك." },
    taskDate: expect.stringMatching(/^\d{4}-\d{2}-15$/),
  });
  expect(calls[1]?.body).not.toHaveProperty("type");
});

test("keeps English on the left in Arabic, as in the design", async ({ page }) => {
  await openAddContent(page);
  await page.goto("/ar/admin/content/new");
  await page.getByRole("combobox", { name: "نوع المحتوى" }).click();
  await page.getByRole("option").first().click();

  const english = await page.getByRole("textbox", { name: "Mission title" }).boundingBox();
  const arabic = await page.getByRole("textbox", { name: "عنوان المهمة" }).boundingBox();
  expect(english && arabic && english.x < arabic.x).toBe(true);
});
