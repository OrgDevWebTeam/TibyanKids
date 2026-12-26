import { test, expect, type Page } from "@playwright/test";
import { silence } from "./silence";

// The content admin's Add content page (tibyan v2, "content admin" · Add content): the Mission,
// Faith, Manners and Story forms,
// with synthetic data: the API answers are mocked. Calls the test does not answer get a 404.

const CONTENT_ADMIN = {
  token: "e2e-content-admin-token",
  user: { id: "e2e-content-0001", role: "content_admin", name: "Huda" },
};

type Call = { method: string; path: string; body: Record<string, unknown> | null };

/** The translator's answer in these tests: the text with its language before it. */
const inOther = (to: string, text: string) => `[${to}] ${text}`;

const PLANETS = {
  quran: [],
  faith: [
    {
      id: "root-faith",
      playable: true,
      contentId: "faith-2",
      code: null,
      title: { en: "Saying Bismillah", ar: "قول بسم الله" },
      ageBand: "9-11",
      level: "beginner",
    },
  ],
  character: [],
  story: [],
};

/**
 * Signs the synthetic content admin in and opens Add content; records each content call. Without a
 * `translator` the author writes both languages.
 */
async function openAddContent(page: Page, translator = true) {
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
    if (url.pathname === "/api/v1/content/planets") {
      return route.fulfill({ json: { status: "success", planets: PLANETS } });
    }
    if (url.pathname === "/api/v1/content/translate") {
      if (request.method() === "GET") return route.fulfill({ json: { available: translator } });
      if (!translator) return route.fulfill({ status: 503, json: { message: "Not available" } });
      const { to, texts } = request.postDataJSON() as { to: string; texts: string[] };
      return route.fulfill({ json: { texts: texts.map((text) => inOther(to, text)) } });
    }
    if (url.pathname.startsWith("/api/v1/stories/")) {
      calls.push({
        method: request.method(),
        path: url.pathname,
        body: request.postDataJSON() as Record<string, unknown> | null,
      });
      if (url.pathname.endsWith("/submit-review")) {
        return route.fulfill({
          json: {
            status: "success",
            story: { id: "m1", status: "in_review", submittedAt: "2026-12-19T10:45:00.000Z" },
          },
        });
      }
      return route.fulfill({ json: { status: "success", package: { id: "p1" } } });
    }
    if (url.pathname.startsWith("/api/v1/content")) {
      const video = url.pathname.endsWith("/video");
      calls.push({
        method: request.method(),
        path: url.pathname,
        // The video goes as a form, not JSON
        body: video ? null : (request.postDataJSON() as Record<string, unknown> | null),
      });
      if (video) {
        return route.fulfill({
          json: {
            status: "success",
            content: {
              _id: "m1",
              video: {
                fileName: "kind-words.mp4",
                size: 38 * 1024 * 1024,
                mimeType: "video/mp4",
                durationSeconds: 90,
                status: "ready",
                uploadedAt: "2026-12-19T10:40:00.000Z",
              },
            },
          },
        });
      }
      return route.fulfill({
        status: request.method() === "POST" ? 201 : 200,
        json: {
          status: "success",
          content: {
            _id: request.method() === "POST" ? `m${calls.length}` : url.pathname.split("/")[4],
            status: "draft",
            updatedAt: "2026-12-19T10:05:00.000Z",
          },
        },
      });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-content");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/content$/);
  // The header button: an empty list shows a second "Add content" once it has loaded
  await page.getByRole("link", { name: "Add content" }).first().click();
  await expect(page).toHaveURL(/\/en\/admin\/content\/new$/);
  return calls;
}

/** A story cannot be sent without its video. Synthetic bytes: the mocked API says it is ready. */
async function addVideo(page: Page) {
  await page.locator('input[type="file"]').setInputFiles({
    name: "kind-words.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from("synthetic video"),
  });
  await expect(page.getByText("kind-words.mp4")).toBeVisible();
}

async function chooseMission(page: Page) {
  await page.getByRole("combobox", { name: "Content type" }).click();
  await page.getByRole("option", { name: "Task", exact: true }).click();
}

test("waits for a type, then asks for the task in the app's language only", async ({ page }) => {
  await openAddContent(page);

  await expect(page.getByRole("heading", { name: "Add content", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send to review" })).toBeDisabled();
  await chooseMission(page);

  await expect(page.getByRole("heading", { name: "The task" })).toBeVisible();
  await expect(page.getByText(/^Write in English only\./)).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "6–8" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("combobox", { name: "Related content" })).toHaveText(
    "Not related · the parent confirms it",
  );
  // No Daily switch: days are picked, or it is a starter task
  await expect(page.getByRole("combobox", { name: "Planet" })).toHaveText("Choose a planet");
  await expect(page.getByRole("switch")).toHaveCount(0);
  await expect(page.getByText("No day chosen yet.")).toBeVisible();
  await page.locator("label", { hasText: "Starter task" }).click();
  await expect(page.getByText("No day chosen yet.")).toBeHidden();
});

test("lists what is missing without naming a language", async ({ page }) => {
  const calls = await openAddContent(page);
  await chooseMission(page);

  await page.getByRole("textbox", { name: "What the child should do" }).fill("Say salam.");
  await page.getByRole("button", { name: "6–8" }).click();
  await page.getByRole("button", { name: "Send to review" }).click();

  const banner = page.getByRole("alert");
  await expect(banner).toContainText("Fix 4 things before you send this to review");
  await expect(banner).toContainText("Title, planet, age band, and day.");
  await expect(page.getByText("Choose the planet it belongs to.")).toBeVisible();
  await expect(page.getByText("Add the title.")).toBeVisible();
  await expect(page.getByText("Choose at least one age band.")).toBeVisible();
  await expect(page.getByText("Choose at least one day.")).toBeVisible();
  expect(calls).toEqual([]);
});

test("translates the task, and sends it for all ages on several days", async ({ page }) => {
  const calls = await openAddContent(page);
  await chooseMission(page);

  await page.getByRole("textbox", { name: "Task title" }).fill("Smile at a neighbour");
  await page.getByRole("combobox", { name: "Planet" }).click();
  await expect(page.getByRole("option")).toHaveText([
    "Arabic planet",
    "Quran planet",
    "Faith planet",
    "Manners planet",
  ]);
  await page.getByRole("option", { name: "Faith planet" }).click();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(/Saved \d/)).toBeVisible();
  expect(calls[0]).toMatchObject({
    method: "POST",
    path: "/api/v1/content",
    body: { type: "task", arabic: { title: "[ar] Smile at a neighbour" }, taskDates: [] },
  });

  await page.getByRole("textbox", { name: "What the child should do" }).fill("Say salam.");
  await page.getByRole("button", { name: "All ages" }).click();
  await expect(page.getByRole("combobox", { name: "Level" })).toHaveText("All levels");
  await page.getByRole("combobox", { name: "Level" }).click();
  await page.getByRole("option", { name: "Intermediate" }).click();
  await expect(page.getByRole("button", { name: "Faith" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Next month" }).click();
  for (const day of [/ 17 /, / 15 /, / 16 /]) await page.getByRole("button", { name: day }).click();
  await page.getByRole("button", { name: /^Take away .* 16 / }).click();
  await page.getByRole("button", { name: "Send to review" }).click();

  await expect(page).toHaveURL(/\/en\/admin\/content$/);
  expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
    "POST /api/v1/content",
    "PATCH /api/v1/content/m1",
    "PATCH /api/v1/content/m1/submit-review",
  ]);
  expect(calls[1]?.body).toMatchObject({
    arabic: { title: "[ar] Smile at a neighbour", taskText: "[ar] Say salam." },
    ageBands: ["6-8", "9-11", "12-14"],
    level: "intermediate",
    domain: "faith",
    starter: false,
    taskDates: [
      expect.stringMatching(/^\d{4}-\d{2}-15$/),
      expect.stringMatching(/^\d{4}-\d{2}-17$/),
    ],
    link: null,
  });
  expect(calls[1]?.body).not.toHaveProperty("type");
});

test("sends a family task, with no planet and nothing that completes it", async ({ page }) => {
  const calls = await openAddContent(page);
  await page.getByRole("combobox", { name: "Content type" }).click();
  await page.getByRole("option", { name: "Family task" }).click();
  await expect(page.getByRole("combobox", { name: "Planet" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "How it is completed" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Faith" })).toHaveCount(0);

  await page.getByRole("textbox", { name: "Task title" }).fill("Cook together");
  await page.getByRole("button", { name: "Send to review" }).click();
  await expect(page.getByRole("alert")).toContainText("What you suggest to parents, and day.");
  await page
    .getByRole("textbox", { name: "What you suggest to parents" })
    .fill("Let your child stir the soup.");
  await page.getByRole("button", { name: "All ages" }).click();
  await page.getByRole("button", { name: "Next month" }).click();
  await page.getByRole("button", { name: / 15 / }).click();
  await page.getByRole("button", { name: "Send to review" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/content$/);
  expect(calls[0]?.body).toMatchObject({ type: "task", domain: null, link: null });
});

test("links a starter task to a lesson, for the children who can open it", async ({ page }) => {
  const calls = await openAddContent(page);
  await chooseMission(page);
  await page.getByRole("textbox", { name: "Task title" }).fill("Learn Bismillah");
  await page.getByRole("textbox", { name: "What the child should do" }).fill("Do the lesson.");
  await page.getByRole("combobox", { name: "Related content" }).click();
  await page
    .getByRole("option", { name: "Faith planet · Saying Bismillah · 9–11 · Beginner" })
    .click();
  await expect(page.getByText(/The parent does not mark it\./)).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Planet" })).toHaveText("Faith planet");
  await expect(page.getByRole("combobox", { name: "Planet" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "9–11" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "9–11" })).toBeDisabled();
  await expect(page.getByRole("combobox", { name: "Level" })).toHaveText("Beginner");
  await expect(page.getByRole("combobox", { name: "Level" })).toBeDisabled();
  await page.locator("label", { hasText: "Starter task" }).click();
  await page.getByRole("button", { name: "Send to review" }).click();

  await expect(page).toHaveURL(/\/en\/admin\/content$/);
  expect(calls[0]?.body).toMatchObject({
    ageBands: ["9-11"],
    domain: "faith",
    starter: true,
    taskDates: [],
    link: { kind: "content", contentRoot: "root-faith" },
  });
});

test("writes in Arabic when the app is in Arabic", async ({ page }) => {
  const calls = await openAddContent(page);
  await page.goto("/ar/admin/content/new");
  await page.getByRole("combobox", { name: "نوع المحتوى" }).click();
  await page.getByRole("option").first().click();

  await expect(page.getByRole("textbox")).toHaveCount(2);
  const title = page.getByRole("textbox", { name: "عنوان المهمة" });
  await expect(title).toHaveAttribute("dir", "rtl");
  await title.fill("ابتسم لجارك");
  await page.getByRole("combobox", { name: "الكوكب" }).click();
  await page.getByRole("option", { name: "كوكب الأخلاق" }).click();
  await page.getByRole("button", { name: "حفظ المسودة" }).first().click();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0]?.body).toMatchObject({
    title: "[en] ابتسم لجارك",
    arabic: { title: "ابتسم لجارك" },
  });
});

test("asks for both languages when there is no translator", async ({ page }) => {
  await openAddContent(page, false);
  await chooseMission(page);
  await expect(page.getByText(/^Translation is not available right now/)).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(4);
  await page.getByRole("textbox", { name: "Task title" }).fill("Smile at a neighbour");
  await page.getByRole("button", { name: "Send to review" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Fix 5 things" })).toContainText(
    "What the child should do, Arabic title, what the child should do in Arabic, planet, and day.",
  );
  const english = await page.getByRole("textbox", { name: "Task title" }).boundingBox();
  const arabic = await page.getByRole("textbox", { name: "عنوان المهمة" }).boundingBox();
  expect(english && arabic && english.x < arabic.x).toBe(true);
});

async function chooseType(page: Page, name: "Faith" | "Manners") {
  await page.getByRole("combobox", { name: "Content type" }).click();
  await page.getByRole("option", { name }).click();
}

test("sends a whole Faith lesson with its source and a question", async ({ page }) => {
  const calls = await openAddContent(page);
  await chooseType(page, "Faith");
  await expect(page.getByRole("heading", { name: "Planet content details" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Level" })).toHaveText("Beginner");

  await page.getByRole("button", { name: "Send to review" }).first().click();
  await expect(page.getByText("Fix 5 things before you send this to review")).toBeVisible();
  expect(calls).toHaveLength(0);

  await page.getByRole("textbox", { name: "Title", exact: true }).fill("Saying Bismillah");
  await page.getByRole("combobox", { name: "Source" }).click();
  await page.getByRole("option", { name: "Hadith" }).click();
  await page.getByRole("textbox", { name: "Reference" }).fill("Sahih al-Bukhari 5376");
  await page.getByRole("textbox", { name: "What the child learns" }).fill("We say Bismillah.");
  await page.getByRole("textbox", { name: "Question", exact: true }).fill("What do we say?");
  const choices = [
    ["Choice A", "Bismillah"],
    ["Choice B", "Good night"],
    ["Choice C", "Goodbye"],
  ];
  for (const [label, text] of choices) {
    await page.getByRole("textbox", { name: label, exact: true }).fill(text ?? "");
  }
  await page.getByRole("button", { name: "Send to review" }).first().click();

  await expect(page).toHaveURL(/\/en\/admin\/content$/);
  const created = calls.find((call) => call.method === "POST");
  expect(created?.body).toMatchObject({
    type: "lesson",
    domain: "faith",
    arabic: { title: "[ar] Saying Bismillah" },
    faith: {
      source: "hadith",
      reference: "Sahih al-Bukhari 5376",
      learns: { en: "We say Bismillah.", ar: "[ar] We say Bismillah." },
    },
    material: {
      format: "faith",
      questions: [{ code: "q1", answer: "a", prompt: { ar: "[ar] What do we say?" } }],
    },
  });
  expect(calls.at(-1)?.path).toBe("/api/v1/content/m1/submit-review");
});

test("saves a Manners lesson with its video and without challenges", async ({ page }) => {
  const calls = await openAddContent(page);
  await chooseType(page, "Manners");
  await page.getByRole("textbox", { name: "Title", exact: true }).fill("Kind words at home");
  // The radios sit inside their labels, as chips and cards: click them as a person does
  await page.locator("label", { hasText: "Home" }).click();
  await expect(page.getByRole("radio", { name: "Home" })).toBeChecked();
  await page.locator("label", { hasText: "Leave challenges out" }).click();
  await expect(page.getByRole("button", { name: "Add question" })).toBeHidden();

  // Synthetic bytes: the mocked API answers as if it were a 1:30 MP4
  await page.locator('input[type="file"]').setInputFiles({
    name: "kind-words.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from("synthetic video"),
  });
  await expect(page.getByText("Ready to publish")).toBeVisible();
  await expect(page.getByText("kind-words.mp4")).toBeVisible();
  await expect(page.getByRole("button", { name: "Replace video" })).toBeVisible();

  const created = calls.find((call) => call.method === "POST");
  expect(created?.body).toMatchObject({
    domain: "character",
    manners: { place: "home" },
    material: null,
  });
  expect(calls.at(-1)).toMatchObject({ method: "PUT", path: "/api/v1/content/m1/video" });
});

test("stops the video for a question of four choices, and ends with a mission", async ({
  page,
}) => {
  const calls = await openAddContent(page);
  await chooseType(page, "Manners");
  await page.getByRole("textbox", { name: "Title", exact: true }).fill("Kind words at home");
  await page.locator('input[type="file"]').setInputFiles({
    name: "kind-words.mp4",
    mimeType: "video/mp4",
    buffer: silence(8),
  });
  await expect(page.getByText("Ready to publish")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add a question here" })).toBeDisabled();

  await page.getByRole("button", { name: "Play the video" }).click();
  await page.waitForFunction(() => (document.querySelector("video")?.currentTime ?? 0) > 1.2);
  await page.getByRole("button", { name: /^Add a question at/ }).click();
  const video = page.locator("video");
  expect(await video.evaluate((element: HTMLVideoElement) => element.paused)).toBe(true);
  await expect(page.getByText(/^Video stops at .?0:0[1-3]/).first()).toBeVisible();

  await page.getByRole("textbox", { name: "Question", exact: true }).fill("What did he say?");
  await page.getByRole("button", { name: "+ Add a choice" }).click();
  await expect(page.getByRole("button", { name: "+ Add a choice" })).toHaveCount(0);
  for (const letter of ["A", "B", "C", "D"]) {
    await page
      .getByRole("textbox", { name: `Choice ${letter}`, exact: true })
      .fill(`Words ${letter}`);
  }
  await page.getByRole("radio", { name: /D/ }).last().check();

  await page.getByRole("switch", { name: "Add a task at the end" }).click();
  await page.getByRole("textbox", { name: "Task title" }).fill("Thank someone at home");
  await page
    .getByRole("textbox", { name: "What the child does", exact: true })
    .fill("Say thank you.");
  await page.getByRole("button", { name: "Save draft" }).first().click();
  await expect.poll(() => calls.at(-1)?.method).toBe("PATCH");

  const body = calls.at(-1)?.body as {
    material: { questions: { at: number; answer: string; choices: unknown[] }[] };
    mission: object;
  };
  expect(body.mission).toEqual({
    title: { en: "Thank someone at home", ar: "[ar] Thank someone at home" },
    task: { en: "Say thank you.", ar: "[ar] Say thank you." },
  });
  const [question] = body.material.questions;
  expect(question?.answer).toBe("d");
  expect(question?.choices).toHaveLength(4);
  expect(question?.at).toBeGreaterThan(1);
  expect(question?.at).toBeLessThan(5);
});

test("keeps a story with its mission and a second task as a draft", async ({ page }) => {
  const calls = await openAddContent(page);
  await page.getByRole("combobox", { name: "Content type" }).click();
  await page.getByRole("option", { name: "Story" }).click();

  const steps = page.getByRole("navigation", { name: "Story steps" });
  await expect(steps.locator('[aria-current="step"]')).toContainText("Story");
  // A story goes to review only from a Preview with nothing missing
  await expect(page.getByRole("button", { name: "Send to review" }).first()).toBeDisabled();

  // Every step opens with nothing filled in; only keeping the draft needs a title
  for (const name of ["Challenge", "Task", "Outcomes", "Preview"]) {
    await page.getByRole("button", { name: `Next: ${name}` }).click();
    await expect(page.getByRole("heading", { name: new RegExp(`· ${name}$`) })).toBeVisible();
    // The task is optional, and the outcomes come with it
    if (name === "Outcomes") {
      await expect(page.getByText(/This story has no task, so it needs no outcomes/)).toBeVisible();
    }
  }
  await expect(page.getByText(/^Missing: the story title, the story video\./)).toBeVisible();
  await expect(page.getByRole("button", { name: "Send to review" }).first()).toBeDisabled();
  await page.getByRole("button", { name: "Save draft" }).first().click();
  await expect(page.getByText("Add the story title first.")).toBeVisible();
  expect(calls).toHaveLength(0);

  await page.getByRole("textbox", { name: "Title", exact: true }).fill("The lost lantern");
  await page.getByRole("button", { name: "9–11" }).click();
  await page.getByRole("button", { name: "All levels" }).click();
  await page.getByRole("button", { name: "Next: Challenge" }).click();
  await expect(page.getByRole("heading", { name: "2 · Challenge" })).toBeVisible();
  await expect(page.getByText(/autosaved/)).toBeVisible();
  expect(calls[0]?.body).toMatchObject({
    type: "story",
    domain: "future_skills",
    ageBands: ["6-8", "9-11"],
    levels: ["beginner", "intermediate", "advanced"],
  });
  // The challenge is optional: off, it goes straight on
  await page.getByRole("button", { name: "Next: Task" }).click();
  await expect(page.getByRole("heading", { name: "3 · Task" })).toBeVisible();

  await page.getByRole("switch", { name: "Add a task", exact: true }).click();
  await page.locator("#story-mission-title-en").fill("Return something that isn't yours");
  await page.getByRole("switch", { name: "Add a second task" }).click();
  await page.locator("#story-second-title-en").fill("Thank someone who helped you");
  await page.getByRole("combobox", { name: "Planet" }).click();
  await page.getByRole("option", { name: "Manners" }).click();
  await page.getByRole("button", { name: "Save draft" }).first().click();

  await expect.poll(() => calls.at(-1)?.body?.secondTaskId).toBeTruthy();
  const missions = calls.filter((call) => call.body?.type === "task");
  expect(missions.map((call) => call.body?.domain)).toEqual(["future_skills", "character"]);
  // The story's own task is for the same children, and at none of their levels only
  expect(missions[0]?.body).toMatchObject({ ageBands: ["6-8", "9-11"], level: null });
  expect(calls.at(-1)).toMatchObject({
    method: "PUT",
    path: "/api/v1/stories/m1/task",
    // The story and its package were saved at step 1, and are again now with the missions
    body: { taskId: "m4", secondTaskId: "m5" },
  });
});

test("builds a story on Building a Story and shows what it misses on the Preview", async ({
  page,
}) => {
  const calls = await openAddContent(page);
  await page
    .getByRole("navigation", { name: "Content pages" })
    .first()
    .getByRole("link", { name: "Building a Story" })
    .click();
  await expect(page).toHaveURL(/\/en\/admin\/building-a-story$/);
  await expect(page.getByRole("heading", { name: "Building a Story", level: 1 })).toBeVisible();
  await expect(page.getByText(/^Draft\s*New story task$/)).toBeVisible();

  await page.getByRole("textbox", { name: "Title", exact: true }).fill("The lost lantern");
  await page.getByRole("button", { name: "Next: Challenge" }).click();
  await page.getByRole("button", { name: "Next: Task" }).click();
  await page.getByRole("switch", { name: "Add a task", exact: true }).click();
  await page.locator("#story-mission-title-en").fill("Return something that isn't yours");
  await page.getByRole("switch", { name: "Add a second task" }).click();
  await page.locator("#story-second-title-en").fill("Thank someone who helped you");
  await page.getByRole("combobox", { name: "Planet" }).click();
  await page.getByRole("option", { name: "Manners" }).click();
  await page.getByRole("button", { name: "Next: Outcomes" }).click();
  await page.getByRole("button", { name: "Next: Preview" }).click();

  await expect(page.getByRole("heading", { name: "5 · Preview" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "The lost lantern" })).toBeVisible();
  await expect(page.getByText("Date and day not set · Manners planet")).toBeVisible();
  await expect(page.getByText("This story can't be sent to review yet")).toBeVisible();
  await expect(
    page.getByText(
      /^Missing: what the child does in the story task, what the child does in the second task, the second task's day and date\. Add them in Step 3 · Task\.$/,
    ),
  ).toBeVisible();
  await expect(
    page.getByText("Missing: at least one outcome. Add them in Step 4 · Outcomes."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Send to review" }).first()).toBeDisabled();
  // Ola's red mark on the step that still misses something
  const steps = page.getByRole("navigation", { name: "Story steps" });
  await expect(steps.getByRole("button", { name: /Task.*something is missing/ })).toBeVisible();
  expect(calls.some((call) => call.path === "/api/v1/stories/m1/task")).toBe(true);

  await page.getByRole("button", { name: "Finish later" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/content$/);
});

test("builds a story in all five steps and sends it to review with its missions", async ({
  page,
}) => {
  const calls = await openAddContent(page);
  await page.goto("/en/admin/building-a-story");
  await expect(page.getByRole("heading", { name: "Building a Story", level: 1 })).toBeVisible();

  // 1 · Story
  await page.getByRole("textbox", { name: "Title", exact: true }).fill("The lost lantern");
  await addVideo(page);
  await page.getByRole("button", { name: "Next: Challenge" }).click();

  // 2 · Challenge (233-243934): one that was begun is kept only with two choices
  await expect(page.getByText(/a question you add at the end of the video/)).toBeVisible();
  await page.getByRole("switch", { name: "Include a challenge" }).click();
  await page.locator("#story-question-en").fill("What did Asia do with the lantern she found?");
  await page.getByRole("button", { name: "Save draft" }).first().click();
  await expect(page.getByText("Add at least two choices.")).toBeVisible();
  await page.getByRole("textbox", { name: "Choice A" }).fill("She gave it back to its owner");
  await page.getByRole("textbox", { name: "Choice B" }).fill("She kept it for herself");
  await page.getByRole("radio", { name: "Correct answer: A" }).check();
  await page.getByRole("button", { name: "Next: Task" }).click();

  // 3 · Mission
  await page.getByRole("switch", { name: "Add a task", exact: true }).click();
  await page.locator("#story-mission-title-en").fill("Return something that isn't yours");
  await page.locator("#story-mission-does-en").fill("Give one thing back to its owner today.");
  await page.getByRole("button", { name: "Next: Outcomes" }).click();

  // 4 · Outcomes (233-243885)
  await expect(page.getByRole("heading", { name: "4 · Outcomes" })).toBeVisible();
  await page
    .getByRole("textbox", { name: "Outcome 1" })
    .fill("Tell the truth, even when it is hard");
  await page.getByRole("button", { name: "Faith", exact: true }).click();
  await page.getByRole("button", { name: "Manners", exact: true }).click();
  await expect(page.getByText("Counts toward Faith, Manners in child growth")).toBeVisible();
  await page.getByRole("button", { name: "Next: Preview" }).click();

  // 5 · Preview (233-244079): the challenge, the outcomes, and Ready for review
  await expect(page.getByText("2 · Answer the challenge")).toBeVisible();
  await expect(
    page.getByText("Tell the truth, even when it is hard · Faith · Manners"),
  ).toBeVisible();
  await expect(page.getByText("Ready for review")).toBeVisible();
  const packages = () => calls.filter((call) => call.path === "/api/v1/stories/m1/task");
  await expect
    .poll(() => packages().at(-1)?.body?.outcomes)
    .toEqual(["Tell the truth, even when it is hard"]);
  // The parents read them in their own language
  expect(calls.filter((call) => call.path === "/api/v1/content/m1").at(-1)?.body).toMatchObject({
    arabic: { outcomes: ["[ar] Tell the truth, even when it is hard"] },
  });
  const pkg = packages().at(-1);
  expect(pkg?.body).toMatchObject({
    outcomes: ["Tell the truth, even when it is hard"],
    outcomeCompetencies: [["faith", "character"]],
    challenge: {
      prompt: "What did Asia do with the lantern she found?",
      arabicPrompt: "[ar] What did Asia do with the lantern she found?",
      options: [
        { text: "She gave it back to its owner", arabicText: "[ar] She gave it back to its owner" },
        { text: "She kept it for herself", arabicText: "[ar] She kept it for herself" },
      ],
      answer: 0,
    },
  });

  // Send to review (436-167157)
  await page.getByRole("button", { name: "Send to review" }).first().click();
  await expect(page.getByText("Sent to review", { exact: true })).toBeVisible();
  expect(calls.at(-1)).toMatchObject({ method: "PATCH", path: "/api/v1/stories/m1/submit-review" });
  await expect(page.getByText(/^In review\s*Sent to review today/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Send to review" })).toHaveCount(0);
  await page.getByRole("link", { name: "Open Approvals" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/in-review$/);
});
