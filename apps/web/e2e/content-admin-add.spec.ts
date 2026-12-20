import { test, expect, type Page } from "@playwright/test";

// The content admin's Add content page (tibyan v2, "content admin" · Add content): the Mission,
// Faith, Manners and Story forms,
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

async function chooseType(page: Page, name: "Faith" | "Manners") {
  await page.getByRole("combobox", { name: "Content type" }).click();
  await page.getByRole("option", { name }).click();
}

test("sends a whole Faith lesson with its source and a question", async ({ page }) => {
  const calls = await openAddContent(page);
  await chooseType(page, "Faith");
  await expect(page.getByRole("heading", { name: "Planet content details" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Level" })).toHaveText("Level 1");

  await page.getByRole("button", { name: "Send to review" }).first().click();
  await expect(page.getByText("Fix 7 things before you send this to review")).toBeVisible();
  expect(calls).toHaveLength(0);

  await page.getByRole("textbox", { name: "Title", exact: true }).fill("Saying Bismillah");
  await page.getByRole("textbox", { name: "العنوان" }).fill("قول بسم الله");
  await page.getByRole("combobox", { name: "Source" }).click();
  await page.getByRole("option", { name: "Hadith" }).click();
  await page.getByRole("textbox", { name: "Reference" }).fill("Sahih al-Bukhari 5376");
  await page.getByRole("textbox", { name: "What the child learns" }).fill("We say Bismillah.");
  await page.getByRole("textbox", { name: "ما يتعلّمه الطفل" }).fill("نقول بسم الله.");
  await page.getByRole("textbox", { name: "Question", exact: true }).fill("What do we say?");
  await page.getByRole("textbox", { name: "السؤال", exact: true }).fill("ماذا نقول؟");
  const choices = [
    ["Choice A", "Bismillah"],
    ["Choice B", "Good night"],
    ["Choice C", "Goodbye"],
    ["الخيار أ", "بسم الله"],
    ["الخيار ب", "تصبح على خير"],
    ["الخيار ج", "مع السلامة"],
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
    faith: { source: "hadith", reference: "Sahih al-Bukhari 5376" },
    material: { format: "faith", questions: [{ code: "q1", answer: "a" }] },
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

test("keeps a story with its mission and a second mission as a draft", async ({ page }) => {
  const calls = await openAddContent(page);
  await page.getByRole("combobox", { name: "Content type" }).click();
  await page.getByRole("option", { name: "Story" }).click();

  const steps = page.getByRole("navigation", { name: "Story steps" });
  await expect(steps.locator('[aria-current="step"]')).toContainText("Story");
  // A story goes to review only from a Preview with nothing missing
  await expect(page.getByRole("button", { name: "Send to review" }).first()).toBeDisabled();

  await page.getByRole("button", { name: "Next: Challenge" }).click();
  await expect(page.getByText("Add the story title in English first.")).toBeVisible();
  expect(calls).toHaveLength(0);

  await page.getByRole("textbox", { name: "Title", exact: true }).fill("The lost lantern");
  await page.getByRole("textbox", { name: "العنوان" }).fill("الفانوس الضائع");
  await page.getByRole("button", { name: "Next: Challenge" }).click();
  await expect(page.getByRole("heading", { name: "2 · Challenge" })).toBeVisible();
  await expect(page.getByText(/autosaved/)).toBeVisible();
  expect(calls[0]?.body).toMatchObject({ type: "story", domain: "future_skills" });
  // The challenge is optional: off, it goes straight on
  await page.getByRole("button", { name: "Next: Mission" }).click();
  await expect(page.getByRole("heading", { name: "3 · Mission" })).toBeVisible();

  await page.locator("#story-mission-title-en").fill("Return something that isn't yours");
  await page.getByRole("switch", { name: "Add a second mission" }).click();
  await page.locator("#story-second-title-en").fill("Thank someone who helped you");
  await page.getByRole("combobox", { name: "Planet" }).click();
  await page.getByRole("option", { name: "Manners" }).click();
  await page.getByRole("button", { name: "Save draft" }).first().click();

  await expect
    .poll(() => calls.some((call) => call.path.startsWith("/api/v1/stories/")))
    .toBe(true);
  const missions = calls.filter((call) => call.body?.type === "task");
  expect(missions.map((call) => call.body?.domain)).toEqual(["future_skills", "character"]);
  expect(calls.at(-1)).toMatchObject({
    method: "PUT",
    path: "/api/v1/stories/m1/task",
    // The story is saved at steps 1 and 2 and again now, so its missions are the 4th and 5th calls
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
  await expect(page.getByText(/^Draft\s*New story mission$/)).toBeVisible();

  await page.getByRole("textbox", { name: "Title", exact: true }).fill("The lost lantern");
  await page.getByRole("textbox", { name: "العنوان" }).fill("الفانوس الضائع");
  await page.getByRole("button", { name: "Next: Challenge" }).click();
  await page.getByRole("button", { name: "Next: Mission" }).click();
  await page.locator("#story-mission-title-en").fill("Return something that isn't yours");
  await page.getByRole("switch", { name: "Add a second mission" }).click();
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
      /^Missing: the story mission's title in Arabic, .*the second mission's day and date\. Add them in Step 3 · Mission\.$/,
    ),
  ).toBeVisible();
  await expect(
    page.getByText("Missing: at least one outcome. Add them in Step 4 · Outcomes."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Send to review" }).first()).toBeDisabled();
  // Ola's red mark on the step that still misses something
  const steps = page.getByRole("navigation", { name: "Story steps" });
  await expect(steps.getByRole("button", { name: /Mission.*something is missing/ })).toBeVisible();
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
  await page.getByRole("textbox", { name: "العنوان" }).fill("الفانوس الضائع");
  await page.getByRole("button", { name: "Next: Challenge" }).click();

  // 2 · Challenge (233-243934): on, it needs its English question and two English choices
  await page.getByRole("switch", { name: "Include a challenge" }).click();
  await page.getByRole("button", { name: "Next: Mission" }).click();
  await expect(page.getByText("Add the question in English.")).toBeVisible();
  await expect(page.getByText("Add at least two choices in English.")).toBeVisible();
  await page.locator("#story-question-en").fill("What did Asia do with the lantern she found?");
  await page.locator("#story-question-ar").fill("ماذا فعلت آسيا بالفانوس الذي وجدته؟");
  await page.getByRole("textbox", { name: "Choice A" }).fill("She gave it back to its owner");
  await page.getByRole("textbox", { name: "Choice B" }).fill("She kept it for herself");
  await page.getByRole("textbox", { name: "الخيار أ" }).fill("أعادته إلى صاحبه");
  await page.getByRole("textbox", { name: "الخيار ب" }).fill("احتفظت به لنفسها");
  await page.getByRole("radio", { name: "Correct answer: A" }).check();
  // The answer is the same in both languages
  await expect(page.getByRole("radio", { name: "الإجابة الصحيحة: أ" })).toBeChecked();
  await page.getByRole("button", { name: "Next: Mission" }).click();

  // 3 · Mission
  await page.locator("#story-mission-title-en").fill("Return something that isn't yours");
  await page.locator("#story-mission-title-ar").fill("أعِد شيئًا ليس لك");
  await page.locator("#story-mission-does-en").fill("Give one thing back to its owner today.");
  await page.locator("#story-mission-does-ar").fill("أعِد شيئًا واحدًا إلى صاحبه اليوم.");
  await page.getByRole("button", { name: "Next: Outcomes" }).click();

  // 4 · Outcomes (233-243885)
  await expect(page.getByRole("heading", { name: "4 · Outcomes" })).toBeVisible();
  await page
    .getByRole("textbox", { name: "Outcome 1" })
    .fill("Tell the truth, even when it is hard");
  await page.getByText("Manners", { exact: true }).click();
  await expect(page.getByText("Counts toward Manners in child growth")).toBeVisible();
  await page.getByRole("button", { name: "Next: Preview" }).click();

  // 5 · Preview (233-244079): the challenge, the outcomes, and Ready for review
  await expect(page.getByText("2 · Answer the challenge")).toBeVisible();
  await expect(page.getByText("Tell the truth, even when it is hard · Manners")).toBeVisible();
  await expect(page.getByText("Ready for review")).toBeVisible();
  const pkg = calls.filter((call) => call.path === "/api/v1/stories/m1/task").at(-1);
  expect(pkg?.body).toMatchObject({
    outcomes: ["Tell the truth, even when it is hard"],
    outcomeCompetencies: ["character"],
    challenge: {
      prompt: "What did Asia do with the lantern she found?",
      arabicPrompt: "ماذا فعلت آسيا بالفانوس الذي وجدته؟",
      options: [
        { text: "She gave it back to its owner", arabicText: "أعادته إلى صاحبه" },
        { text: "She kept it for herself", arabicText: "احتفظت به لنفسها" },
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
  await page.getByRole("link", { name: "Open In review" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/in-review$/);
});
