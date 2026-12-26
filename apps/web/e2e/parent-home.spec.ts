import { test, expect, type Page } from "@playwright/test";

// The dashboard home's cards (Figma "Parent Dashboard", section 1) on synthetic data: the API
// answers are mocked. Today's tasks with their count, Pending observations (the latest day's, and
// a link to the rest), From the growth map, the teacher's latest message and Quran progress. The
// clock is fixed on Monday 14 Dec 2026 in Amman, so yesterday is Sunday and the rest are Saturday's.

test.use({ timezoneId: "Asia/Amman" });

const NOW = new Date("2026-12-14T09:00:00+03:00");

const PARENT = {
  token: "e2e-parent-token",
  user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
  family: { id: "f00000000000000000000001" },
};

const LAYLA = "c00000000000000000000001";
const TEACHER = "t00000000000000000000001";

const mission = (id: string, title: string, assignedAt: string, done: boolean) => ({
  id,
  status: done ? "completed" : "pending",
  assignedAt,
  completedAt: done ? assignedAt : null,
  task: { title, description: "", estimatedMinutes: 10, domain: "character" },
  observation: done ? { status: "independent" } : null,
});

const TASKS = [
  mission("m5", "Share your snack with someone at home", "2026-12-14T08:00:00+03:00", false),
  mission("m4", "Make your bed and tidy up together", "2026-12-14T07:00:00+03:00", true),
  mission("m3", "Help set the table for dinner", "2026-12-13T12:00:00+03:00", false),
  mission("m2", "Water the plants together", "2026-12-12T12:00:00+03:00", false),
  mission("m1", "Say good morning to the family", "2026-12-12T07:00:00+03:00", true),
  // Suggested to the parents today: on Family tasks only, not under Today's tasks
  { ...mission("f1", "Cook together", "2026-12-14T07:00:00+03:00", false), forParent: true },
];

const level = (domain: string, value: number | null) => ({
  domain,
  totalCompetencies: 4,
  assessedCompetencies: value === null ? 0 : 2,
  status: value === null ? "not_assessed" : "assessed",
  level: value,
  confidence: value === null ? null : "medium",
  evidenceCount: value === null ? 0 : 3,
  nextGoal: null,
});

const STORIES = {
  line: {
    en: "Layla chose to share in 3 of 4 story decisions this week.",
    ar: "اختارت ليلى المشاركة في 3 من 4 قرارات قصصية هذا الأسبوع.",
  },
  domain: "character",
  value: { en: "Generosity", ar: "الكرم" },
  trend: "rising",
};

const growth = (stories: unknown) => ({
  status: "success",
  childId: LAYLA,
  domains: ["faith", "quran", "arabic", "character", "future_skills"].map((name) =>
    level(name, name === "quran" ? null : 2),
  ),
  recentEvidence: [],
  period: "week",
  history: [],
  narrative: null,
  stories,
});

const QURAN = {
  current: {
    surah: 112,
    name: { en: "Al-Ikhlas", ar: "الإخلاص" },
    ayah: 3,
    ayat: 4,
    ayatMemorized: 2,
    percent: 50,
  },
  surahsMemorized: 2,
  waitingForTeacher: 1,
  surahs: [],
  reviews: [],
};

const NOTE = {
  id: "msg2",
  from: "teacher",
  text: "Layla recited with confidence today.",
  voice: null,
  readAt: null,
  createdAt: "2026-12-14T07:00:00+03:00",
};

const REPLY = {
  id: "msg3",
  from: "parent",
  text: "Thank you! We will practise at home.",
  voice: null,
  readAt: null,
  createdAt: "2026-12-14T08:30:00+03:00",
};

/** The parent's API: Layla, her tasks, Growth Map, Quran progress, one teacher and a message. */
async function mockParent(
  page: Page,
  { stories = STORIES as unknown, messages = [NOTE] as unknown[] } = {},
) {
  const calls = { replies: [] as unknown[], reads: [] as unknown[] };
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const child = `/api/v1/children/${LAYLA}`;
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
              journeyWeek: 12,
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
    if (path === `${child}/tasks`)
      return route.fulfill({ json: { status: "success", count: TASKS.length, tasks: TASKS } });
    if (path === `${child}/insights/weekly`)
      return route.fulfill({ json: { status: "success", insight: null } });
    if (path === `${child}/growth`) return route.fulfill({ json: growth(stories) });
    if (path === `${child}/quran-progress`)
      return route.fulfill({ json: { status: "success", progress: QURAN } });
    if (path === `${child}/teachers`) {
      return route.fulfill({
        json: {
          status: "success",
          bookingMinutes: 30,
          teachers: [
            {
              id: TEACHER,
              name: "Ustadha Mariam",
              timeZone: "Asia/Amman",
              windows: [],
              taken: [],
            },
          ],
        },
      });
    }
    // What the teacher teaches comes from their profile (docs/contracts/teacher-profile.md).
    if (path === `${child}/teachers/${TEACHER}/profile`) {
      return route.fulfill({
        json: {
          status: "success",
          teacher: { name: "Ustadha Mariam", subjects: ["quran"] },
        },
      });
    }
    const conversation = `${child}/teachers/${TEACHER}/messages`;
    if (path === conversation && route.request().method() === "POST") {
      calls.replies.push(route.request().postDataJSON());
      return route.fulfill({ status: 201, json: { status: "success", message: REPLY } });
    }
    if (path === `${conversation}/read`) {
      calls.reads.push(route.request().postDataJSON());
      return route.fulfill({ json: { status: "success", read: 1 } });
    }
    if (path === conversation) return route.fulfill({ json: { status: "success", messages } });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return calls;
}

const START = { en: "Start session", ar: "ابدأ الجلسة" } as const;

/** Signs the synthetic parent in; the dashboard home opens. */
async function openDashboard(page: Page, locale: "en" | "ar" = "en") {
  await page.clock.setFixedTime(NOW);
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: START[locale] }).click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/dashboard\\?child=${LAYLA}$`), {
    timeout: 20000,
  });
}

test("shows today's count, the latest pending day, and the rest in the same card", async ({
  page,
}) => {
  await mockParent(page);
  await openDashboard(page);

  const today = page.getByRole("article", { name: "Today's tasks" });
  await expect(today.getByText("2 real-life tasks, seen all day")).toBeVisible();
  await expect(today.getByRole("article")).toHaveCount(2);
  await expect(page.getByText("Cook together")).toHaveCount(0);

  const pending = page.getByRole("article", { name: "Pending observations" });
  await expect(pending.getByText("Help set the table for dinner")).toBeVisible();
  await expect(pending.getByText("Water the plants together")).toHaveCount(0);
  await expect(pending.getByText("2", { exact: true })).toBeVisible();
  // The older day opens in the card (Ola, 14/12), not on Family tasks.
  await pending.getByRole("button", { name: "1 more from Saturday" }).click();
  await expect(pending.getByText("Water the plants together")).toBeVisible();
  await expect(pending.getByText("Saturday · Manners")).toBeVisible();
  await expect(pending.getByRole("button", { name: "1 more from Saturday" })).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/en/dashboard\\?child=${LAYLA}$`));
});

test("shows the growth map, the teacher's message and Quran progress", async ({ page }) => {
  await mockParent(page);
  await openDashboard(page);

  await expect(page.getByText("Age 7 · Little Explorer · Week 12 of the journey")).toBeVisible();

  const growthCard = page.getByRole("article", { name: "From the growth map" });
  await expect(growthCard.getByText(STORIES.line.en)).toBeVisible();
  await expect(growthCard.getByText("Manners · Generosity rising")).toBeVisible();

  const teacher = page.getByRole("article", { name: "Ustadha Mariam" });
  await expect(teacher.getByText("Quran teacher · 2 hours ago")).toBeVisible();
  await expect(teacher.getByText("New")).toBeVisible();

  const quran = page.getByRole("article", { name: "Quran progress" });
  await expect(quran.getByText("1 recording waiting for teacher review")).toBeVisible();
  await expect(quran.getByRole("link", { name: "Open" })).toHaveAttribute(
    "href",
    `/en/dashboard/quran?child=${LAYLA}`,
  );
});

test("without story decisions the growth map card stays hidden", async ({ page }) => {
  await mockParent(page, { stories: null });
  await openDashboard(page);

  await expect(page.getByRole("article", { name: "Quran progress" })).toBeVisible();
  await expect(page.getByRole("article", { name: "From the growth map" })).toHaveCount(0);
});

test("in Arabic the cards read from the right", async ({ page }) => {
  await mockParent(page);
  await openDashboard(page, "ar");

  await expect(page.getByText("مهمتان من الحياة، متاحتان طوال اليوم")).toBeVisible();
  await expect(page.getByRole("button", { name: "ملاحظة أخرى من السبت" })).toBeVisible();
  await expect(page.getByText(STORIES.line.ar)).toBeVisible();
});

test("the child's menu opens and folds from the arrow only", async ({ page }) => {
  await mockParent(page);
  await openDashboard(page);

  const arrow = page.getByRole("button", { name: "Menu for Layla" });
  const qr = page.getByRole("button", { name: "QR code" });
  await expect(arrow).toHaveAttribute("aria-expanded", "true");
  await expect(qr).toBeVisible();

  await arrow.click();
  await expect(qr).toHaveCount(0);

  // The name opens Layla's dashboard and leaves the menu folded.
  await page.getByRole("link", { name: /^Layla Age 7/ }).click();
  await expect(page).toHaveURL(new RegExp(`/en/dashboard\\?child=${LAYLA}$`));
  await expect(qr).toHaveCount(0);
  await expect(arrow).toHaveAttribute("aria-expanded", "false");

  await arrow.click();
  await expect(qr).toBeVisible();
});

test("the parent replies once to the teacher's message, in the card", async ({ page }) => {
  const calls = await mockParent(page);
  await openDashboard(page);

  const teacher = page.getByRole("article", { name: "Ustadha Mariam" });
  // Shown unread: marked read up to it.
  await expect.poll(() => calls.reads).toEqual([{ lastMessageId: "msg2" }]);

  await teacher.getByRole("button", { name: "Reply" }).click();
  const box = teacher.getByRole("textbox", { name: "Your reply to Ustadha Mariam" });
  await expect(box).toBeFocused();
  await expect(box).toHaveAttribute("placeholder", "Thank the teacher or ask a question");
  await expect(
    teacher.getByText("You can reply once to this note. Replying is not required."),
  ).toBeVisible();
  await box.fill(REPLY.text);
  await teacher.getByRole("button", { name: "Send reply" }).click();

  await expect(teacher.getByText("Your reply", { exact: true })).toBeVisible();
  expect(calls.replies).toEqual([{ text: REPLY.text }]);
  await expect(teacher.getByText(REPLY.text)).toBeVisible();
  await expect(teacher.getByText("Sent · you can reply once to each note")).toBeVisible();
  await expect(teacher.getByRole("button", { name: "Reply" })).toHaveCount(0);
});

test("after the parent has replied, the card shows the reply and no Reply", async ({ page }) => {
  await mockParent(page, { messages: [REPLY, { ...NOTE, readAt: "2026-12-14T08:00:00+03:00" }] });
  await openDashboard(page, "ar");

  const teacher = page.getByRole("article", { name: "Ustadha Mariam" });
  await expect(teacher.getByText("ردّك", { exact: true })).toBeVisible();
  await expect(teacher.getByText("تم الإرسال · يمكن الرد مرة واحدة على كل ملاحظة")).toBeVisible();
  await expect(teacher.getByRole("button", { name: "الرد" })).toHaveCount(0);
});
