import { test, expect, type Page } from "@playwright/test";
import { mockTranslator } from "./translator";

// The content admin's Planets Content page (tibyan v2, "content admin" · Planets Content,
// 432-164337), its empty state (432-164370), New planet content (450-189168) and Edit planet
// content (450-189859), with synthetic data: the API answers are mocked. Calls the test does not
// answer get a 404.

const CONTENT_ADMIN = {
  token: "e2e-content-admin-token",
  user: { id: "e2e-content-0001", role: "content_admin", name: "Huda" },
};

const lesson = (id: string, title: string, more = {}) => ({
  id: `root-${id}`,
  contentId: id,
  code: `CW-01${id.slice(1)}`,
  title: { en: title, ar: null },
  ageBand: "9-11",
  level: "intermediate",
  ...more,
});
const surah = (id: string, en: string, count: number) => ({
  id,
  title: { en, ar: "سورة" },
  ayat: Array.from({ length: count }, (_, at) => ({ ayah: at + 1, text: `آية ${at + 1}` })),
});
const PLANETS = {
  quran: [surah("1", "Al-Fatiha", 7), surah("112", "Al-Ikhlas", 4), surah("114", "An-Nas", 6)],
  faith: [lesson("p31", "Synthetic faith one"), lesson("p32", "Synthetic faith two")],
  character: [lesson("p0", "Synthetic planet lesson 0")],
  story: [lesson("s1", "Synthetic story", { level: null })],
};
const WORDS = ["house", "pen", "sun", "door"].map((en, at) => ({
  code: `W-${at}`,
  text: ["بيت", "قلم", "شمس", "باب"][at],
  meaning: { ar: null, en },
}));

const content = (id: string, title: string, more = {}) => ({
  _id: id,
  code: `CW-02${id.slice(1)}`,
  title,
  type: "task",
  domain: "faith",
  ageBand: "9-11",
  level: "beginner",
  status: "published",
  updatedAt: "2026-12-02T10:00:00.000Z",
  ...more,
});
const TASKS = [
  content("t10", "Synthetic faith task", {
    taskDate: "2026-12-22",
    taskDates: ["2026-12-22", "2026-12-24"],
    ageBands: ["6-8", "9-11", "12-14"],
  }),
  content("t11", "Synthetic starter task", { domain: "character", starter: true, level: null }),
  content("t12", "Synthetic brush your teeth", { domain: undefined }),
  content("t13", "Synthetic linked task", { domain: "character", taskDate: "2026-12-23" }),
];
const WAITING = [
  content("w10", "Synthetic waiting lesson", { type: "lesson", status: "in_review" }),
  content("w11", "Synthetic waiting task", {
    domain: "quran",
    status: "approved",
    taskDate: "2026-12-30",
  }),
];

type Sent = { method: string; path: string; body: unknown };
type Answer = (method: string, path: string) => object | null;

/**
 * Signs the synthetic content admin in and opens Planets Content. Records each call that changes
 * content; `answer` answers the calls the page does not make itself.
 */
async function openPlanets(page: Page, answer: Answer = () => null) {
  const sent: Sent[] = [];
  await page.route("**/api/v1/**", (route) => {
    const { pathname: path, searchParams: query } = new URL(route.request().url());
    const method = route.request().method();
    if (method !== "GET" && path !== "/api/v1/auth/login") {
      sent.push({ method, path, body: route.request().postDataJSON() as unknown });
    }
    const own = answer(method, path);
    if (own) return route.fulfill({ json: { status: "success", ...own } });
    if (path === "/api/v1/auth/login") {
      return route.fulfill({ json: { status: "success", ...CONTENT_ADMIN } });
    }
    if (path === "/api/v1/notifications") {
      return route.fulfill({
        json: { status: "success", unread: 0, next: null, notifications: [] },
      });
    }
    if (path === "/api/v1/content") {
      const items = [...TASKS, ...WAITING].filter((item) =>
        (query.get("statuses") ?? query.get("status") ?? "").split(",").includes(item.status),
      );
      return route.fulfill({
        json: { status: "success", items, total: items.length, pages: 1 },
      });
    }
    if (path === "/api/v1/content/planets") {
      return route.fulfill({
        json: {
          status: "success",
          planets: PLANETS,
          tasks: TASKS.map(({ _id }) => ({
            id: `root-${_id}`,
            contentId: _id,
            linked: _id === "t13",
          })),
        },
      });
    }
    if (path === "/api/v1/content/quran-plans") {
      const plan = { days: null, updatedAt: null };
      const days = [
        { surah: 112, fromAyah: 1, toAyah: 1 },
        { surah: 112, fromAyah: 2, toAyah: 2 },
      ];
      const plans = [
        { ...plan, level: "beginner", days },
        { ...plan, level: "intermediate" },
        { ...plan, level: "advanced" },
      ];
      return route.fulfill({ json: { status: "success", plans } });
    }
    if (path === "/api/v1/content/arabic-levels") {
      const levels = [{ level: "intermediate", stage: "words", items: WORDS }];
      return route.fulfill({ json: { status: "success", levels } });
    }
    if (method === "PUT") return route.fulfill({ json: { status: "success" } });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await mockTranslator(page);
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-content");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/content$/);
  await page.getByRole("link", { name: "Planets Content", exact: true }).first().click();
  await expect(page).toHaveURL(/\/en\/admin\/planets-content$/);
  return { sent };
}

const planet = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const show = (page: Page, name: string) =>
  planet(page, name).getByRole("button", { name }).first().click();
const level = (page: Page, planetName: string, name: string) =>
  planet(page, planetName).getByRole("region", { name, exact: true });
const openLevel = (page: Page, planetName: string, name: string) =>
  level(page, planetName, name).getByRole("button", { name }).first().click();
const row = (page: Page, text: string) => page.getByRole("listitem").filter({ hasText: text });

test("each planet opens with its arrow and shows its content", async ({ page }) => {
  await openPlanets(page);
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(6);
  await expect(planet(page, "Quran planet")).toContainText("Surahs: 3");
  await expect(row(page, "Al-Fatiha")).toHaveCount(0);

  await show(page, "Quran planet");
  // A level with a plan shows only its days and their ayat
  await expect(level(page, "Quran planet", "Beginner")).toContainText("Days: 2");
  await openLevel(page, "Quran planet", "Beginner");
  await expect(page.getByText("Day 2: Al-Ikhlas, ayat 2 to 2")).toBeVisible();
  await expect(page.getByText("آية 2")).toBeVisible();
  await expect(page.getByText("آية 3")).toHaveCount(0);
  await openLevel(page, "Quran planet", "Intermediate");
  await expect(page.getByRole("list", { name: "Intermediate" }).getByText("Ayat:")).toHaveCount(3);
  await page.getByRole("button", { name: "Show Al-Ikhlas" }).click();
  await expect(page.getByText("آية 4")).toBeVisible();

  await show(page, "Arabic planet");
  await openLevel(page, "Arabic planet", "Intermediate");
  await expect(row(page, "house")).toBeVisible();

  await show(page, "Story planet");
  await expect(page.getByText("No stories at this level yet.")).toHaveCount(3);
  await expect(level(page, "Story planet", "No level yet")).toContainText("Synthetic story");
  await show(page, "Story planet");
  await expect(page.getByText("No stories at this level yet.")).toHaveCount(0);

  // Arabic has no days to plan: the admin adds to it
  await expect(planet(page, "Arabic planet").getByRole("link", { name: "Edit plan" })).toHaveCount(
    0,
  );
  await planet(page, "Arabic planet")
    .getByRole("link", { name: "Add letters, words and sentences" })
    .click();
  await expect(page.getByRole("heading", { name: "Your Arabic items" })).toBeVisible();
});

test("dragging an item, or its menu, changes the order and saves it", async ({ page }) => {
  const { sent } = await openPlanets(page);
  await show(page, "Quran planet");
  await openLevel(page, "Quran planet", "Advanced");
  const surahs = page.getByRole("list", { name: "Advanced" }).locator("> li");
  await row(page, "An-Nas").dragTo(row(page, "Al-Fatiha"), { targetPosition: { x: 200, y: 6 } });
  await expect(surahs.first()).toContainText("An-Nas");
  await expect
    .poll(() => sent.at(-1))
    .toEqual({
      method: "PUT",
      path: "/api/v1/content/planets/quran/order",
      body: { items: ["114", "1", "112"] },
    });

  await page.getByRole("button", { name: "Move An-Nas" }).click();
  await expect(page.getByRole("menuitem", { name: "Move to first" })).toBeDisabled();
  // Surahs stay on the Quran planet
  await expect(page.getByRole("menuitem")).toHaveCount(4);
  await page.getByRole("menuitem", { name: "Move to last" }).click();
  await expect(surahs.last()).toContainText("An-Nas");
  await expect(page.getByText("The new order is saved.")).toBeAttached();

  await show(page, "Arabic planet");
  await openLevel(page, "Arabic planet", "Intermediate");
  await page.getByRole("button", { name: "Move باب" }).click();
  await page.keyboard.press("Enter");
  await expect
    .poll(() => sent.at(-1))
    .toMatchObject({
      path: "/api/v1/content/arabic-levels/intermediate/order",
      body: { items: ["W-3", "W-0", "W-1", "W-2"] },
    });
});

test("an order that is not saved goes back to the last saved one", async ({ page }) => {
  await openPlanets(page);
  await page.route("**/api/v1/content/planets/faith/order", (route) => route.abort());
  await show(page, "Faith planet");
  await page.getByRole("button", { name: "Move Synthetic faith two", exact: true }).click();
  await page.getByRole("menuitem", { name: "Move up" }).click();
  await expect(page.getByText("The new order was not saved.", { exact: false })).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Intermediate" }).locator("> li").first(),
  ).toContainText("Synthetic faith one");
});

test("a Manners lesson dragged to the Faith planet is sent to review there", async ({ page }) => {
  const { sent } = await openPlanets(page, editAnswers([{ status: "published" }]));
  await show(page, "Manners planet");
  // Both ends of the drag have to be on the screen
  await page.setViewportSize({ width: 1280, height: 1400 });
  await row(page, "Synthetic planet lesson 0").dragTo(planet(page, "Faith planet"));
  const dialog = page.getByRole("dialog", { name: "Move to Faith planet?" });
  await expect(dialog).toContainText("until a Review admin approves the move");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);

  // The menu does the same
  await page.getByRole("button", { name: "Move Synthetic planet lesson 0", exact: true }).click();
  await page.getByRole("menuitem", { name: "Move to Faith planet" }).click();
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Moving to Faith planet")).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Faith/ })).toBeChecked();
  // What the new planet asks for is still missing
  await page.getByRole("button", { name: "Send to review" }).first().click();
  expect(sent).toHaveLength(0);

  await page.getByRole("combobox", { name: "Source" }).click();
  await page.getByRole("option", { name: "Hadith" }).click();
  await page.getByRole("textbox", { name: "Reference" }).fill("Synthetic 1");
  await page.getByRole("textbox", { name: "What the child learns" }).fill("A synthetic lesson.");
  await page.getByRole("button", { name: "Send to review" }).first().click();
  await expect(page).toHaveURL(/planets-content\?open=faith$/);
  expect(sent.find(({ method }) => method === "PATCH")?.body).toMatchObject({
    domain: "faith",
    manners: null,
    faith: { source: "hadith", reference: "Synthetic 1" },
  });
});

test("fits a phone in Arabic", async ({ page }) => {
  await openPlanets(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/ar/admin/planets-content?open=faith");
  await page.getByRole("button", { name: "نقل Synthetic faith one" }).click();
  await expect(page.getByRole("menuitem", { name: "انقل إلى كوكب الأخلاق" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("New planet content asks for the category, then saves the lesson on it", async ({ page }) => {
  const { sent } = await openPlanets(page, (method, path) =>
    method === "POST" && path === "/api/v1/content"
      ? { content: { _id: "n1", updatedAt: "2026-12-19T10:00:00.000Z" } }
      : null,
  );
  await page.goto("/en/admin/planets-content/new");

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
  const { sent } = await openPlanets(page, editAnswers([{ status: "published" }]));
  await show(page, "Manners planet");
  await page.getByRole("link", { name: "Edit Synthetic planet lesson 0" }).click();

  await expect(page).toHaveURL(/\/en\/admin\/planets-content\/edit$/);
  await expect(page.getByRole("heading", { name: "Synthetic kind words", level: 1 })).toBeVisible();
  await expect(page.getByText("CP-0014 · published 2 Dec · Manners planet")).toBeVisible();
  await expect(page.getByText("Children still see the published version")).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Manners/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /^Faith/ })).toBeDisabled();

  await page.getByRole("textbox", { name: "Title", exact: true }).fill("Synthetic kinder words");
  await page.getByRole("button", { name: "Send to review" }).first().click();

  await expect(page).toHaveURL(/\/en\/admin\/planets-content\?open=character$/);
  expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual([
    "POST /api/v1/content/p0/new-version",
    "PATCH /api/v1/content/v2",
    "PATCH /api/v1/content/v2/submit-review",
  ]);
  expect(sent[1]?.body).toMatchObject({
    title: "Synthetic kinder words",
    arabic: { title: "[ar] Synthetic kinder words" },
    domain: "character",
  });
});

test("Edit planet content waits for a version already in review", async ({ page }) => {
  const { sent } = await openPlanets(
    page,
    editAnswers([{ status: "published" }, { status: "in_review" }]),
  );
  await show(page, "Manners planet");
  await page.getByRole("link", { name: "Edit Synthetic planet lesson 0" }).click();

  await expect(
    page.getByText("A newer version of this content is already in Drafts or Approvals."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Send to review" }).first()).toBeDisabled();

  await page.getByRole("button", { name: "Discard changes" }).first().click();
  await expect(page).toHaveURL(/\/en\/admin\/planets-content\?open=character$/);
  expect(sent).toHaveLength(0);
});

test("tasks and what waits for review are on their own planet", async ({ page }) => {
  await openPlanets(page);
  const faith = planet(page, "Faith planet");
  // Each lesson is on its level, with its age band
  await expect(faith).toContainText("Published lessons: 2 · Tasks: 1 · Waiting for review: 1");
  await expect(planet(page, "Story planet")).toContainText(/Published stories: 1$/);

  await show(page, "Faith planet");
  const task = faith.getByRole("list", { name: "Tasks" }).getByRole("listitem");
  await expect(task).toContainText("Synthetic faith task");
  // Apart from the levels, with its own age band and level
  await expect(level(page, "Faith planet", "Tasks").getByRole("listitem")).toHaveCount(1);
  await expect(task).toContainText("All ages");
  await expect(task).toContainText("Beginner");
  await expect(task).toContainText("CW-0210 · 22 Dec + 1 more");
  await expect(level(page, "Faith planet", "Intermediate")).toContainText("Lessons: 2");
  await expect(row(page, "Synthetic faith one")).toContainText("Ages 9–11");
  const beginner = level(page, "Faith planet", "Beginner");
  await expect(beginner).toContainText("Lessons: 0 · Waiting for review: 1");
  const waiting = beginner.getByRole("list", { name: "Waiting for review" }).getByRole("listitem");
  await expect(waiting).toContainText("Synthetic waiting lesson");
  await expect(waiting).toContainText("Ages 9–11");
  await expect(waiting).toContainText("Pending");

  await show(page, "Quran planet");
  await expect(planet(page, "Quran planet")).toContainText("Wed, 30 Dec");

  await show(page, "Manners planet");
  await expect(planet(page, "Manners planet")).toContainText("Starter task");
  await expect(level(page, "Manners planet", "Tasks")).toContainText("All levels");
});

test("a lesson is created on its level, and moves to another", async ({ page }) => {
  const { sent } = await openPlanets(page, editAnswers([{ status: "published" }]));
  await show(page, "Manners planet");
  const advanced = level(page, "Manners planet", "Advanced");
  await advanced.getByRole("link", { name: "Create a lesson" }).click();
  await expect(page).toHaveURL(/planets-content\/new$/);
  await expect(page.getByRole("radio", { name: /^Manners/ })).toBeChecked();
  await expect(page.getByRole("combobox", { name: "Level" })).toHaveText("Advanced");
  await page.goBack();

  await show(page, "Story planet");
  await level(page, "Story planet", "Intermediate")
    .getByRole("link", { name: "Create a story" })
    .click();
  await expect(page.getByRole("button", { name: "Intermediate" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.goBack();

  await show(page, "Manners planet");
  await row(page, "Synthetic planet lesson 0").dragTo(advanced);
  await page
    .getByRole("dialog", { name: "Move to Advanced?" })
    .getByRole("button", { name: "Continue" })
    .click();
  await expect(page.getByRole("combobox", { name: "Level" })).toHaveText("Advanced");
  await page.getByRole("button", { name: "Send to review" }).first().click();
  await expect(page).toHaveURL(/planets-content\?open=character$/);
  expect(sent.find(({ method }) => method === "PATCH")?.body).toMatchObject({
    level: "advanced",
    domain: "character",
  });
});

test("a lesson stays until it is removed, which asks first", async ({ page }) => {
  let fails = true;
  const { sent } = await openPlanets(page, (method) =>
    method === "DELETE" && !fails ? { content: {} } : null,
  );
  await show(page, "Faith planet");
  await page.getByRole("button", { name: "Remove Synthetic faith one" }).click();
  const dialog = page.getByRole("dialog", { name: "Remove it for good?" });
  await expect(dialog).toContainText("“Synthetic faith one” leaves the planet");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect(sent).toHaveLength(0);

  await page.getByRole("button", { name: "Remove Synthetic faith one" }).click();
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(dialog).toContainText("It was not removed. Try again.");
  fails = false;
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("It was removed.")).toBeAttached();
  expect(sent.at(-1)).toMatchObject({ method: "DELETE", path: "/api/v1/content/p31" });
});

test("Edit task sends a new version to review, also to another planet", async ({ page }) => {
  const { sent } = await openPlanets(page, (method, path) => {
    if (method === "GET" && path === "/api/v1/content/t10") {
      return {
        content: {
          ...TASKS[0],
          pillars: ["faith"],
          taskText: "Do a synthetic thing.",
          arabic: { title: "مهمة تجريبية", taskText: "افعل شيئًا تجريبيًا." },
          publishedAt: "2026-12-01T10:00:00.000Z",
        },
      };
    }
    if (path === "/api/v1/content/t10/versions") return { versions: [{ status: "published" }] };
    if (path === "/api/v1/content/t10/new-version") return { content: { _id: "v2" } };
    if (path === "/api/v1/content/v2") {
      return { content: { _id: "v2", updatedAt: "2026-12-19T10:00:00.000Z" } };
    }
    if (path === "/api/v1/content/v2/submit-review") return { content: { _id: "v2" } };
    return null;
  });
  await show(page, "Faith planet");
  await page.getByRole("link", { name: "Edit Synthetic faith task" }).click();

  await expect(page).toHaveURL(/\/en\/admin\/tasks\/edit$/);
  await expect(page.getByRole("heading", { name: "Edit task", level: 1 })).toBeVisible();
  await expect(page.getByText("CW-0210 · published 1 Dec")).toBeVisible();
  await page.getByRole("combobox", { name: "Planet" }).click();
  await page.getByRole("option", { name: "Manners planet" }).click();
  await page.getByRole("textbox", { name: "Task title" }).fill("Synthetic task b");
  await page.getByRole("button", { name: "Send to review" }).first().click();

  // Back to the planet it is on now
  await expect(page).toHaveURL(/\/en\/admin\/planets-content\?open=character$/);
  expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual([
    "POST /api/v1/content/t10/new-version",
    "PATCH /api/v1/content/v2",
    "PATCH /api/v1/content/v2/submit-review",
  ]);
  expect(sent[1]?.body).toMatchObject({
    domain: "character",
    pillars: ["character"],
    // Only the changed text is translated again; the reviewer's Arabic stays
    arabic: { title: "[ar] Synthetic task b", taskText: "افعل شيئًا تجريبيًا." },
  });
});

test("family tasks are apart from every planet", async ({ page }) => {
  await openPlanets(page);
  const family = planet(page, "Family tasks");
  await expect(family).toContainText("Published tasks: 1");
  await show(page, "Family tasks");
  await expect(family.getByRole("listitem")).toContainText("Synthetic brush your teeth");
  await show(page, "Manners planet");
  await expect(planet(page, "Manners planet")).not.toContainText("brush your teeth");

  await family.getByRole("link", { name: "Create a family task" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/content\/new$/);
  await expect(page.getByRole("combobox", { name: "Content type" })).toHaveText("Family task");
  await expect(page.getByRole("combobox", { name: "Planet" })).toHaveCount(0);
  // It is written to the parent, and only they read it
  await expect(page.getByRole("textbox", { name: "What you suggest to parents" })).toBeVisible();
  await expect(page.getByText(/Children don't see it\.$/)).toBeVisible();
});

test("a task is dragged to another place or planet, and never to the family tasks", async ({
  page,
}) => {
  const { sent } = await openPlanets(page, (method, path) => {
    if (path === "/api/v1/content/t11/new-version") return { content: { _id: "v2" } };
    if (path === "/api/v1/content/v2") return { content: { _id: "v2" } };
    if (path === "/api/v1/content/v2/submit-review") return { content: { _id: "v2" } };
    if (method === "GET" && path === "/api/v1/content/t11") return { content: TASKS[1] };
    if (path === "/api/v1/content/t11/versions") return { versions: [{ status: "published" }] };
    return null;
  });
  await page.setViewportSize({ width: 1280, height: 2000 });
  await show(page, "Manners planet");
  const tasks = level(page, "Manners planet", "Tasks").getByRole("listitem");
  await expect(tasks).toHaveCount(2);

  // Its place among the planet's tasks
  await row(page, "Synthetic linked task").dragTo(row(page, "Synthetic starter task"), {
    targetPosition: { x: 200, y: 6 },
  });
  await expect(tasks.first()).toContainText("Synthetic linked task");
  await expect
    .poll(() => sent.at(-1))
    .toEqual({
      method: "PUT",
      path: "/api/v1/content/planets/tasks/order",
      body: { items: ["root-t13", "root-t11"] },
    });
  // What a lesson completes stays on that lesson's planet
  await page.getByRole("button", { name: "Move Synthetic linked task", exact: true }).click();
  await expect(page.getByRole("menuitem")).toHaveCount(4);
  await page.keyboard.press("Escape");

  // A family task is another kind of thing
  sent.length = 0;
  await row(page, "Synthetic starter task").dragTo(planet(page, "Family tasks"));
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // To another planet: a new version goes to review
  await row(page, "Synthetic starter task").dragTo(planet(page, "Faith planet"));
  const dialog = page.getByRole("dialog", { name: "Move to Faith planet?" });
  await dialog.getByRole("button", { name: "Send to review" }).click();
  await expect(page.getByText("The task was sent to review for its new place.")).toBeAttached();
  expect(sent).toEqual([
    { method: "POST", path: "/api/v1/content/t11/new-version", body: null },
    { method: "PATCH", path: "/api/v1/content/v2", body: { domain: "faith" } },
    { method: "PATCH", path: "/api/v1/content/v2/submit-review", body: null },
  ]);

  // An older task that cannot go as it is opens in Edit task with its new planet chosen
  await page.route("**/api/v1/content/v2/submit-review", (route) =>
    route.fulfill({ status: 409, json: { message: "Not ready", problems: [] } }),
  );
  await page.getByRole("button", { name: "Move Synthetic starter task", exact: true }).click();
  await page.getByRole("menuitem", { name: "Move to Quran planet" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Send to review" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/tasks\/edit$/);
  await expect(page.getByRole("combobox", { name: "Planet" })).toHaveText("Quran planet");
});
