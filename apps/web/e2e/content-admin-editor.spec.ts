import { test, expect, type Page } from "@playwright/test";
import { mockTranslator } from "./translator";

// The content admin's Content editor (tibyan v2, "content admin", 119-4329), drawn for a story, with
// synthetic data: the API answers are mocked. Calls the test does not answer get a 404.

const CONTENT_ADMIN = {
  token: "e2e-content-admin-token",
  user: { id: "e2e-content-0001", role: "content_admin", name: "Huda" },
};

type Call = { method: string; path: string; body: Record<string, unknown> | null };

const STORY = {
  _id: "s1",
  type: "story",
  title: "Asia & Sham: The lost lantern",
  ageBand: "6-8",
  level: "beginner",
  domain: "future_skills",
  pillars: ["future_skills"],
  version: 8,
  outcomes: ["Explain why we return things that aren't ours"],
  challenge: { question: "What should Sham do with the lantern?" },
  arabic: {
    title: "آسيا وشام: الفانوس الضائع",
    challengeQuestion: "ماذا يجب أن تفعل شام بالفانوس؟",
  },
  video: {
    fileName: "asia-sham-lantern.mp4",
    size: 48 * 1024 * 1024,
    mimeType: "video/mp4",
    durationSeconds: 252,
    status: "ready",
    uploadedAt: "2026-12-19T10:30:00.000Z",
  },
  updatedAt: "2026-12-19T10:40:00.000Z",
  updatedBy: { id: "e2e-content-0001", name: "Huda K." },
};

const MISSION = {
  _id: "t1",
  type: "task",
  title: "Return what you borrowed",
  ageBand: "6-8",
  domain: "future_skills",
  pillars: ["future_skills", "faith", "character"],
  taskText: "Return something you borrowed and say thank you.",
  arabic: { title: "أعِد ما استعرته", taskText: "أعِد شيئًا استعرته وقُل شكرًا." },
  status: "draft",
  updatedAt: "2026-12-19T10:40:00.000Z",
};

const PUBLISHED_MISSION = {
  ...MISSION,
  status: "published",
  story: { id: "s1", title: STORY.title, status: "published", after: true },
};

/** Signs the synthetic content admin in and opens the story in the editor; records each change. */
async function openEditor(page: Page, status = "draft") {
  const calls: Call[] = [];
  await page.route("**/api/v1/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    if (url.pathname === "/api/v1/auth/login") {
      return route.fulfill({ json: { status: "success", ...CONTENT_ADMIN } });
    }
    if (url.pathname === "/api/v1/notifications") {
      return route.fulfill({
        json: { status: "success", unread: 0, next: null, notifications: [] },
      });
    }
    if (method !== "GET") {
      calls.push({
        method,
        path: url.pathname,
        body: request.postDataJSON() as Record<string, unknown> | null,
      });
    }
    // Planets Content lists a published task of the story; `status` is what the editor then reads
    if (url.pathname === "/api/v1/content/planets") {
      const planets = { quran: [], faith: [], character: [], story: [] };
      const tasks = [{ id: "root-t1", contentId: "t1", linked: false }];
      return route.fulfill({ json: { status: "success", planets, tasks } });
    }
    if (url.pathname === "/api/v1/content/quran-plans") {
      return route.fulfill({ json: { status: "success", plans: [] } });
    }
    if (url.pathname === "/api/v1/content/arabic-levels") {
      return route.fulfill({ json: { status: "success", levels: [] } });
    }
    if (url.pathname === "/api/v1/content" && url.searchParams.has("statuses")) {
      return route.fulfill({ json: { status: "success", items: [], total: 0, pages: 0 } });
    }
    if (url.pathname === "/api/v1/content" && method === "GET") {
      return route.fulfill({
        json: { status: "success", items: [PUBLISHED_MISSION], total: 1, pages: 1 },
      });
    }
    if (url.pathname === "/api/v1/stories/s1/task") {
      return route.fulfill({
        json: {
          status: "success",
          package: {
            taskId: "t1",
            secondTaskId: null,
            outcomes: [],
            vocabulary: [],
            challenge: { prompt: null, options: [] },
          },
        },
      });
    }
    if (url.pathname === "/api/v1/content/s1/video" && method === "DELETE") {
      return route.fulfill({
        json: { status: "success", content: { ...STORY, video: undefined } },
      });
    }
    if (url.pathname.startsWith("/api/v1/content") && (method === "POST" || method === "PATCH")) {
      const id = method === "POST" ? "t2" : (url.pathname.split("/")[4] ?? "");
      return route.fulfill({
        status: method === "POST" ? 201 : 200,
        json: { status: "success", content: { _id: id, updatedAt: "2026-12-19T10:45:00.000Z" } },
      });
    }
    if (url.pathname === "/api/v1/content/s1") {
      return route.fulfill({ json: { status: "success", content: { ...STORY, status } } });
    }
    if (url.pathname === "/api/v1/content/t1") {
      return route.fulfill({ json: { status: "success", content: MISSION } });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await mockTranslator(page);
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-content");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/content$/);
  // On Planets Content, Edit of a story's task sends the story's id with the link
  await page.getByRole("link", { name: "Planets Content", exact: true }).first().click();
  await page.getByRole("button", { name: /^Story planet/ }).click();
  await page.getByRole("link", { name: "Edit Return what you borrowed" }).first().click();
  await expect(page).toHaveURL(/\/en\/admin\/content\/edit$/);
  await expect(page.getByRole("heading", { name: "Asia & Sham: The lost lantern" })).toBeVisible();
  return calls;
}

test("opens a story draft as Ola drew it", async ({ page }) => {
  await openEditor(page);
  await expect(page.getByText("v8 · saved")).toContainText("by Huda K.");
  // One language to write: the app's own
  await expect(page.locator("#editor-question-en")).toBeVisible();
  await expect(page.locator("#editor-question-ar")).toHaveCount(0);
  await expect(page.locator("#story-mission-title-en")).toHaveValue("Return what you borrowed");
  await expect(page.getByText("2 selected: Faith, Manners")).toBeVisible();
  await expect(page.getByText("48 MB · story video")).toBeVisible();
  // A story goes to review once the steps Ola has not drawn yet are built
  await expect(page.getByRole("button", { name: "Send to review" }).first()).toBeDisabled();
});

test("saves the challenge, the outcomes and a second task", async ({ page }) => {
  const calls = await openEditor(page);
  await page.locator("#editor-question-en").fill("What would you do with the lantern?");
  await page.getByRole("button", { name: "+ Add outcome" }).click();
  await page.getByRole("textbox", { name: "Outcome 2" }).fill("Choose the honest action");
  await page.locator("#story-second-title-en").fill("Thank someone who helped you");

  await page.getByRole("button", { name: "Save draft" }).first().click();
  await expect(page.getByText("Choose the planet where the second task appears.")).toBeVisible();
  expect(calls).toHaveLength(0);

  await page.getByRole("combobox", { name: "Planet" }).click();
  await page.getByRole("option", { name: "Manners" }).click();
  await page.getByRole("button", { name: "Save draft" }).first().click();

  await expect.poll(() => calls.some((call) => call.method === "PUT")).toBe(true);
  expect(calls[0]).toMatchObject({
    method: "PATCH",
    path: "/api/v1/content/s1",
    body: {
      challenge: { question: "What would you do with the lantern?" },
      arabic: { challengeQuestion: "[ar] What would you do with the lantern?" },
      outcomes: ["Explain why we return things that aren't ours", "Choose the honest action"],
      levels: ["beginner"],
    },
  });
  expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({
    type: "task",
    domain: "character",
  });
});

test("takes the video off with the bin", async ({ page }) => {
  const calls = await openEditor(page);
  await page.getByRole("button", { name: "Remove asia-sham-lantern.mp4" }).click();
  await expect(page.getByText("48 MB · story video")).toBeHidden();
  expect(calls).toEqual([{ method: "DELETE", path: "/api/v1/content/s1/video", body: null }]);
});

test("opens published content read-only", async ({ page }) => {
  await openEditor(page, "published");
  await expect(page.getByText("Published content cannot be changed here yet.")).toBeVisible();
  await expect(page.locator("#editor-title-en")).toBeDisabled();
  await expect(page.locator("#editor-title-ar")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Save draft" })).toHaveCount(0);
});
