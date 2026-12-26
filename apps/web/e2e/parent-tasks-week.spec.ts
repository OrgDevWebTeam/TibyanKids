import { test, expect, type Page } from "@playwright/test";

// Family Tasks' week switcher (#167) with synthetic data: the API answers are mocked, so this
// week, last week and an empty week can be shown without a real child. The clock is fixed on
// Wednesday 25 Nov 2026 in Amman, so this week (from Monday, as the API counts) is 23–29 Nov.
// Calls the test does not answer get a 404, which every page shows as an error of its own.

test.use({ timezoneId: "Asia/Amman" });

const NOW = new Date(Date.UTC(2026, 10, 25, 12, 0));

const PARENT = {
  token: "e2e-parent-token",
  user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
  family: { id: "f00000000000000000000001" },
};

const LAYLA = "c00000000000000000000001";

const mission = (id: string, title: string, assignedAt: string, done: boolean) => ({
  id,
  status: done ? "completed" : "pending",
  assignedAt,
  completedAt: done ? assignedAt : null,
  task: { title, description: "", estimatedMinutes: 10, domain: "character" },
  observation: done ? { status: "independent" } : null,
});

// This week: Monday all answered, Tuesday and today one of two.
const THIS_WEEK = [
  mission("a6", "Share your snack with someone at home", "2026-11-25T11:00:00.000Z", false),
  mission("a5", "Make your bed and tidy up together", "2026-11-25T06:00:00.000Z", true),
  mission("a4", "Help set the table for dinner", "2026-11-24T11:00:00.000Z", false),
  mission("a3", "Thank someone who helped you", "2026-11-24T06:00:00.000Z", true),
  mission("a2", "Water the plants together", "2026-11-23T11:00:00.000Z", true),
  mission("a1", "Say good morning to the family", "2026-11-23T06:00:00.000Z", true),
  // Last Saturday's, still open: behind "1 more from Saturday" under Pending observations.
  mission("a0", "Read a short story together", "2026-11-21T11:00:00.000Z", false),
];

// This week's value (#178), sent with this week's missions only.
const WEEKLY_VALUE = {
  week: "2026-11-23",
  name: { en: "Generosity", ar: "الكرم" },
  totalTasks: 5,
  completedTasks: 3,
};

const LAST_WEEK = [
  mission("b2", "Tidy the toys after playing", "2026-11-18T11:00:00.000Z", false),
  mission("b1", "Help carry the shopping bags", "2026-11-17T06:00:00.000Z", true),
];

/**
 * The parent's API: one child (Layla) with consent, her missions, and the last weekly report when it
 * has ideas. Keeps the weeks asked.
 */
async function mockParent(page: Page, thisWeek = THIS_WEEK, ideas?: object[]) {
  const weeks: (string | null)[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === "/api/v1/auth/login")
      return route.fulfill({ json: { status: "success", ...PARENT } });
    if (path === "/api/v1/children") {
      return route.fulfill({
        json: {
          status: "success",
          children: [
            {
              id: LAYLA,
              name: "Layla",
              gender: "female",
              dateOfBirth: "2019-05-01T00:00:00.000Z",
              ageBand: "6-8",
              status: "active",
              hasPin: true,
            },
          ],
        },
      });
    }
    if (path === `/api/v1/consents/${LAYLA}`) {
      return route.fulfill({
        json: {
          status: "success",
          consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }],
        },
      });
    }
    if (ideas && path === `/api/v1/children/${LAYLA}/insights/weekly`) {
      const insight = {
        id: "w1",
        from: "2026-11-16",
        to: "2026-11-22",
        evidenceStatus: "sufficient",
        progress: [],
        recommendedActions: ideas,
        message: null,
      };
      return route.fulfill({ json: { status: "success", insight } });
    }
    if (path === `/api/v1/children/${LAYLA}/tasks`) {
      const week = url.searchParams.get("week");
      if (route.request().resourceType() === "fetch") weeks.push(week);
      let tasks: unknown[] = [];
      if (week === null) tasks = thisWeek;
      else if (week === "2026-11-16") tasks = LAST_WEEK;
      const weeklyValue = week === null ? WEEKLY_VALUE : null;
      return route.fulfill({
        json: { status: "success", count: tasks.length, tasks, weeklyValue },
      });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return weeks;
}

const TEXT = {
  en: { start: "Start session", tab: "Family tasks" },
  ar: { start: "ابدأ الجلسة", tab: "المهام العائلية" },
} as const;

/** Signs the synthetic parent in, then opens Family tasks. */
async function openTasks(page: Page, locale: "en" | "ar" = "en") {
  await page.clock.setFixedTime(NOW);
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: TEXT[locale].start }).click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/dashboard\\?child=${LAYLA}$`), {
    timeout: 20000,
  });
  await page.getByRole("link", { name: TEXT[locale].tab, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/dashboard/tasks\\?child=${LAYLA}$`), {
    timeout: 20000,
  });
}

test("shows this week's days, goes back a week at a time and stops at this week", async ({
  page,
}) => {
  const weeks = await mockParent(page);
  await openTasks(page);

  const main = page.getByRole("main");
  // The week the switcher names, read out when it changes.
  const label = main.locator("header [aria-live]");
  await expect(label).toHaveText("Week 48 · 23–29 Nov");
  const previous = main.getByRole("button", { name: "Previous week" });
  const next = main.getByRole("button", { name: "Next week" });
  await expect(next).toBeDisabled();

  // This week: each day says how its missions went.
  const card = main.getByRole("region", { name: "This week" });
  await expect(card.getByRole("listitem")).toHaveText([
    "MMonday: all done",
    "1/2TTuesday: 1 of 2 done",
    "1/2WWednesday: 1 of 2 done",
    "–TThursday: no tasks",
    "–FFriday: no tasks",
    "–SSaturday: no tasks",
    "–SSunday: no tasks",
  ]);
  await expect(main.getByText("Share your snack with someone at home")).toBeVisible();

  // Last week: its own missions, asked by its first day.
  await previous.click();
  await expect(label).toHaveText("Week 47 · 16–22 Nov");
  await expect(main.getByText("Help carry the shopping bags")).toBeVisible();
  await expect(main.getByText("Tidy the toys after playing")).toBeVisible();
  await expect(main.getByText("Share your snack with someone at home")).toHaveCount(0);
  await expect(main.getByRole("region", { name: "Week 47 · 16–22 Nov" })).toBeVisible();
  await expect(next).toBeEnabled();

  // A week without missions.
  await previous.click();
  await expect(label).toHaveText("Week 46 · 9–15 Nov");
  await expect(main.getByRole("heading", { name: "No tasks this week" })).toBeVisible();

  // Back to this week, where Next stops.
  await next.click();
  await next.click();
  await expect(label).toHaveText("Week 48 · 23–29 Nov");
  await expect(next).toBeDisabled();
  // Development mode may ask twice, so only which weeks were asked counts.
  expect(new Set(weeks)).toEqual(new Set([null, "2026-11-16", "2026-11-09"]));
});

test("names the week in Arabic", async ({ page }) => {
  await mockParent(page);
  await openTasks(page, "ar");

  const main = page.getByRole("main");
  const label = main.locator("header [aria-live]");
  await expect(label).toHaveText("الأسبوع 48 · 23–29 نوفمبر");
  await expect(main.getByRole("region", { name: "هذا الأسبوع" })).toBeVisible();
  await main.getByRole("button", { name: "الأسبوع السابق" }).click();
  await expect(label).toHaveText("الأسبوع 47 · 16–22 نوفمبر");
});

test("shows this week's value, today's progress and the latest pending day, the rest on request", async ({
  page,
}) => {
  await mockParent(page);
  await openTasks(page);

  const main = page.getByRole("main");
  const value = main.getByRole("region", { name: "This week's value: Generosity" });
  await expect(value).toContainText("3 of 5 generosity tasks");
  await expect(main.getByText("1 of 2 tasks done today")).toBeVisible();
  await expect(main.getByRole("heading", { name: "Today's tasks" })).toBeVisible();
  // No time chip on the cards (Osama, 14/12).
  await expect(main.getByText("10 min")).toHaveCount(0);

  const pending = main.getByRole("region", { name: "Pending observations" });
  await expect(pending).toContainText("From yesterday — still counts toward growth");
  await expect(pending.getByText("Help set the table for dinner")).toBeVisible();
  await expect(pending.getByText("Read a short story together")).toHaveCount(0);
  await pending.getByRole("button", { name: "1 more from Saturday" }).click();
  await expect(pending.getByText("Read a short story together")).toBeVisible();
  await expect(pending.getByRole("button", { name: "1 more from Saturday" })).toHaveCount(0);

  // The value is this week's only (Osama, 14/12).
  await main.getByRole("button", { name: "Previous week" }).click();
  await expect(main.getByText("Help carry the shopping bags")).toBeVisible();
  await expect(main.getByRole("region", { name: /This week's value/ })).toHaveCount(0);
});

test("family tasks are apart from the child's tasks, and not counted with them", async ({
  page,
}) => {
  const suggested = {
    ...mission("f1", "Cook something together", "2026-11-25T06:00:00.000Z", false),
    forParent: true,
  };
  await mockParent(page, [suggested, ...THIS_WEEK]);
  await openTasks(page);

  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1, name: "Family tasks" })).toBeVisible();
  const family = main.getByRole("region", { name: "Recommended actions" });
  await expect(family.getByText("Cook something together")).toBeVisible();
  await expect(family.getByRole("button", { name: "Mark as done" })).toBeVisible();
  const today = main.getByRole("region", { name: "Today's tasks" });
  await expect(today.getByText("Cook something together")).toHaveCount(0);
  await expect(main.getByText("1 of 2 tasks done today")).toBeVisible();
  await expect(main.getByText("Wednesday: 1 of 2 done")).toBeAttached();
});

test("Recommended actions has the last report's ideas, on this week only", async ({ page }) => {
  await mockParent(page, THIS_WEEK, [
    {
      en: "Trace the letter together",
      ar: "ارسما الحرف معًا",
      contentId: "i1",
      minutes: 5,
      domain: "arabic",
    },
    { en: "Plant a seed", ar: "ازرعا بذرة", contentId: "i2", minutes: null, domain: null },
  ]);
  await openTasks(page);

  const main = page.getByRole("main");
  const box = main.getByRole("region", { name: "Recommended actions" });
  await expect(box).toContainText(/Pick one — .?Layla.?’s next journey adapts/);
  await expect(box.getByRole("listitem")).toHaveText([
    "Trace the letter together5 min · Arabic",
    "Plant a seed",
  ]);
  await main.getByRole("button", { name: "Previous week" }).click();
  await expect(main.getByText("Help carry the shopping bags")).toBeVisible();
  await expect(box).toHaveCount(0);
});

test("Recommended actions says when there is nothing yet", async ({ page }) => {
  await mockParent(page);
  await openTasks(page, "ar");
  const box = page.getByRole("main").getByRole("region", { name: "إجراءات مقترحة" });
  await expect(box).toContainText("تظهر هنا أفكار لتفعلوها معًا");
});

test("a day without a planned task says so under Today's tasks", async ({ page }) => {
  await mockParent(
    page,
    THIS_WEEK.filter(({ assignedAt }) => assignedAt < "2026-11-25"),
  );
  await openTasks(page);

  const today = page.getByRole("main").getByRole("region", { name: "Today's tasks" });
  await expect(today.getByText(/No task is planned for today/)).toBeVisible();
  await expect(page.getByText("Help set the table for dinner")).toBeVisible();
});

test("reads today's progress and the value in Arabic", async ({ page }) => {
  await mockParent(page);
  await openTasks(page, "ar");

  const main = page.getByRole("main");
  await expect(main.getByText("تمّت مهمة من مهمتين اليوم")).toBeVisible();
  const value = main.getByRole("region", { name: "قيمة الأسبوع: الكرم" });
  await expect(value).toContainText("3 من 5 مهام للكرم");
  await expect(main.getByRole("button", { name: "ملاحظة أخرى من السبت" })).toBeVisible();
});

test("a done task takes one more note for 24 hours after the answer", async ({ page }) => {
  await mockParent(page);
  const sent: unknown[] = [];
  let status = 500;
  await page.route("**/tasks/a5/observation", (route) => {
    expect(route.request().method()).toBe("PATCH");
    sent.push(route.request().postDataJSON());
    return route.fulfill({ status, json: { status: status === 200 ? "success" : "error" } });
  });
  await openTasks(page);

  const card = page.getByRole("main").getByRole("article", { name: "Make your bed and tidy up" });
  await card.getByRole("button", { name: "Add a note" }).click();
  const box = card.getByRole("textbox", { name: "Note for this task" });
  await expect(box).toBeFocused();
  await expect(card.getByRole("button", { name: "Save note" })).toBeDisabled();
  await box.fill("  She started on her own.  ");

  // A failed save keeps the words.
  await card.getByRole("button", { name: "Save note" }).click();
  await expect(card.getByText("We couldn't save your note.")).toBeVisible();
  await expect(box).toHaveValue("  She started on her own.  ");

  status = 200;
  await card.getByRole("button", { name: "Save note" }).click();
  await expect(card.getByText("She started on her own.", { exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Add a note" })).toHaveCount(0);
  await expect(box).toHaveCount(0);
  expect(sent).toEqual([{ note: "She started on her own." }, { note: "She started on her own." }]);
});

test("says when a note can no longer be added", async ({ page }) => {
  await mockParent(page);
  await page.route("**/tasks/a5/observation", (route) =>
    route.fulfill({ status: 409, json: { message: "The note window has expired" } }),
  );
  await openTasks(page);

  const card = page.getByRole("main").getByRole("article", { name: "Make your bed and tidy up" });
  await card.getByRole("button", { name: "Add a note" }).click();
  await card.getByRole("textbox", { name: "Note for this task" }).fill("Late");
  await card.getByRole("button", { name: "Save note" }).click();
  await expect(card.getByText("A note can't be added to this task anymore.")).toBeVisible();
  await expect(card.getByRole("button", { name: "Save note" })).toHaveCount(0);
});

test("a suggestion for parents says what to do and is marked done", async ({ page }) => {
  const suggestion = {
    id: "s1",
    status: "pending",
    assignedAt: "2026-11-25T07:00:00.000Z",
    completedAt: null,
    today: true,
    forParent: true,
    task: {
      title: "Talk about the lantern",
      description: null,
      domain: null,
      arabicTitle: "تحدثا عن الفانوس",
      text: { en: "Ask your child why Asia gave it back.", ar: "اسأل طفلك لماذا أعادته آسيا." },
    },
    observation: null,
  };
  // Yesterday's was for yesterday only
  const over = {
    ...suggestion,
    id: "s0",
    assignedAt: "2026-11-24T07:00:00.000Z",
    today: false,
    status: "expired",
    task: { ...suggestion.task, title: "Yesterday's suggestion" },
  };
  // A story's task is the child's; under it is what the parents should know about the story
  const ofStory = {
    ...suggestion,
    id: "s2",
    forParent: false,
    story: {
      title: { en: "The lost lantern", ar: "الفانوس الضائع" },
      notes: [{ en: "Asia gives back what is not hers.", ar: "آسيا تعيد ما ليس لها." }],
    },
    task: { ...suggestion.task, title: "Give one thing back" },
  };
  await mockParent(page, [suggestion, over, ofStory] as unknown as typeof THIS_WEEK);
  const done: string[] = [];
  await page.route("**/api/v1/children/*/tasks/*/done", (route) => {
    done.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
    return route.fulfill({ json: { status: "success", duplicate: false } });
  });
  await openTasks(page);

  const card = page.getByRole("article", { name: "Talk about the lantern" });
  await expect(card).toContainText("Family task");
  await expect(card).toContainText("Ask your child why Asia gave it back.");
  await expect(card.getByText("How did it go?")).toHaveCount(0);
  await expect(page.getByText("Yesterday's suggestion")).toHaveCount(0);
  const given = page.getByRole("article", { name: "Give one thing back" });
  await expect(given).toContainText("The lost lantern");
  await expect(given).toContainText("Asia gives back what is not hers.");
  await expect(given).not.toContainText("Family task");

  await card.getByRole("button", { name: "Mark as done" }).click();
  await expect(card.getByText("Done", { exact: true })).toBeVisible();
  expect(done).toEqual([`POST /api/v1/children/${LAYLA}/tasks/s1/done`]);
});
