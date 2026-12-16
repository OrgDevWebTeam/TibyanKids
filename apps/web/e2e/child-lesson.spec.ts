import { test, expect, type Page } from "@playwright/test";

// The child's reminder of a booked lesson (Figma "Child World · 6–8", section 9c, "Live session
// reminder"): 15 minutes before it the pet says so, with Join on Google Meet, and the bell keeps
// it. Synthetic data: the API answers are mocked and Google Meet is a stub page.

const LAYLA = "c00000000000000000000001";
const BOOKING = "b00000000000000000000001";
const MEET = "https://meet.google.com/abc-defg-hij";
const START = Date.UTC(2026, 11, 3, 14, 20);
const minutesBefore = (minutes: number) => new Date(START - minutes * 60_000);

const AYAH = { surah: 112, ayah: 1, text: "نص تجريبي" };
const STORIES = [
  { id: "s00000000000000000000001", title: "Kindness", domain: "character" },
  { id: "s00000000000000000000002", title: "Colours of the sky", domain: "future_skills" },
];

type Options = { link?: boolean; teachers?: boolean; placed?: boolean };

async function mockFamily(
  page: Page,
  { link = true, teachers = true, placed = true }: Options = {},
) {
  const state = { link, booked: true, rooms: [] as string[] };
  const layla = {
    id: LAYLA,
    name: "Layla",
    gender: "female",
    dateOfBirth: "2019-05-01T00:00:00.000Z",
    ageBand: "6-8",
    status: "active",
    hasPin: true,
  };
  const answers: Record<string, () => object> = {
    "/api/v1/auth/login": () => ({
      token: "e2e-parent-token",
      user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
      family: { id: "f00000000000000000000001" },
    }),
    "/api/v1/children": () => ({ children: [layla] }),
    [`/api/v1/consents/${LAYLA}`]: () => ({
      consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }],
    }),
    [`/api/v1/children/${LAYLA}/pin/verify`]: () => ({ ok: true }),
    [`/api/v1/children/${LAYLA}`]: () => ({ child: layla }),
    // Read as the tracks, or started as a test (the same address).
    [`/api/v1/children/${LAYLA}/placement`]: () => ({
      tracks: placed ? [] : [{ track: "quran", status: "not_started" }],
      placement: {
        id: "p1",
        track: "quran",
        questions: [
          {
            code: "q1",
            prompt: { en: "Pick a word", ar: "اختر كلمة" },
            choices: [
              { id: "a", en: "Sun", ar: "شمس" },
              { id: "b", en: "Moon", ar: "قمر" },
            ],
          },
        ],
      },
    }),
    "/api/v1/quran/ayat": () => ({
      ayat: [{ ...AYAH, surahNameAr: "سورة تجريبية", surahNameEn: "Test surah" }],
    }),
    [`/api/v1/children/${LAYLA}/quran-sessions`]: () => ({
      session: {
        id: "q00000000000000000000001",
        surah: 112,
        ayatInSurah: 4,
        status: "active",
        currentAyah: 1,
        secondsLeft: 600,
        forTeacher: [],
        tries: [],
      },
    }),
    [`/api/v1/children/${LAYLA}/today`]: () => ({
      plan: {
        date: "2026-12-03",
        timeZone: "Asia/Amman",
        items: [
          { kind: "ayah", reasonRule: "continue_quran", ...AYAH },
          ...STORIES.map(({ id, title, domain }) => ({
            kind: "content",
            reasonRule: "resume_lesson",
            contentId: id,
            title,
            type: "story",
            domain,
            estimatedMinutes: 10,
          })),
        ],
      },
    }),
    ...Object.fromEntries(
      STORIES.map(({ id, title, domain }) => [
        `/api/v1/stories/${id}/task`,
        () => ({
          story: { id, title },
          task: { title: "Help at home", description: "", estimatedMinutes: 10, domain },
          challenge: { prompt: "What do you do?", options: [{ text: "Help" }, { text: "Wait" }] },
        }),
      ]),
    ),
    [`/api/v1/children/${LAYLA}/bookings`]: () => ({
      familyTimeZone: "Asia/Amman",
      bookings: state.booked
        ? [
            {
              id: BOOKING,
              teacherId: "t1",
              childId: LAYLA,
              weekday: 4,
              start: "17:20",
              end: "17:50",
              minutes: 30,
              timeZone: "Asia/Amman",
              hasMeetingLink: state.link,
              topic: null,
              nextLesson: {
                date: "2026-12-03",
                startsAt: new Date(START).toISOString(),
                endsAt: new Date(START + 30 * 60_000).toISOString(),
                topic: "Arabic letters",
              },
            },
          ]
        : [],
    }),
  };
  if (teachers) {
    answers[`/api/v1/children/${LAYLA}/teachers`] = () => ({
      bookingMinutes: 30,
      teachers: [
        { id: "t1", name: "Ustadha Mariam", timeZone: "Asia/Amman", windows: [], taken: [] },
      ],
    });
  }
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/room")) {
      state.rooms.push(`${route.request().method()} ${path}`);
      return route.fulfill({
        json: { status: "success", room: { provider: "google_meet", url: MEET } },
      });
    }
    const answer = answers[path];
    if (answer) return route.fulfill({ json: { status: "success", ...answer() } });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page
    .context()
    .route("https://meet.google.com/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<title>Meet stub</title>" }),
    );
  await page.addInitScript((child) => {
    localStorage.setItem("tibyan.pets.v1", JSON.stringify({ [child]: "cat" }));
  }, LAYLA);
  return state;
}

async function openSpaceHome(page: Page, locale: "en" | "ar", now: Date, first = "today") {
  await page.clock.install({ time: now });
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page
    .getByRole("button", { name: locale === "en" ? "Start session" : "ابدأ الجلسة" })
    .click();
  await page
    .getByRole("link", { name: /Enter child interface|الدخول لواجهة الطفل/ })
    .first()
    .click();
  for (const key of ["1", "2", "3", "4"]) {
    await page.getByRole("button", { name: key, exact: true }).click();
  }
  await expect(page).toHaveURL(new RegExp(`/${locale}/${first}$`), { timeout: 20000 });
}

const bubble = (page: Page) =>
  page.getByRole("region", { name: /Your class starts in|Class time!|حصّتك بعد|حان وقت/ });

test("the pet reminds the child 15 minutes before, and Join opens the link", async ({ page }) => {
  const state = await mockFamily(page);
  await openSpaceHome(page, "en", minutesBefore(18));
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
  await expect(bubble(page)).toBeHidden();

  await page.clock.fastForward("03:10");
  await expect(bubble(page)).toContainText("Your class starts in 15 minutes");
  await expect(bubble(page)).toContainText("Ustadha Mariam");
  await expect(bubble(page)).toContainText("Arabic letters");
  // Without the child's name.
  await expect(bubble(page)).not.toContainText("Layla");
  expect(state.rooms).toEqual([]);

  const popup = page.waitForEvent("popup");
  await bubble(page).getByRole("button", { name: "Join on Google Meet" }).click();
  await (await popup).waitForURL(MEET);
  expect(state.rooms).toEqual([`POST /api/v1/children/${LAYLA}/bookings/${BOOKING}/room`]);
  await expect(bubble(page)).toBeHidden();
});

test("closed, it stays in the bell, and comes back when the class starts", async ({ page }) => {
  await mockFamily(page);
  await openSpaceHome(page, "en", minutesBefore(10));
  await bubble(page).getByRole("button", { name: "Close" }).click();
  await expect(bubble(page)).toBeHidden();

  await page.getByRole("button", { name: /^Notifications, 1 unread/ }).click();
  await expect(page.getByRole("button", { name: "Join on Google Meet" })).toBeEnabled();
  await page.keyboard.press("Escape");

  await page.clock.fastForward("10:30");
  await expect(bubble(page)).toContainText("Class time!");
  await expect(bubble(page)).toContainText("is waiting for you.");
});

test("in Arabic with no link yet, Join is locked until the teacher adds it", async ({ page }) => {
  const state = await mockFamily(page, { link: false, teachers: false });
  await openSpaceHome(page, "ar", minutesBefore(12));
  await expect(bubble(page)).toContainText(/حصّتك بعد 1[12] دقيقة/);
  await expect(bubble(page)).toContainText("رابط الحصة لم يصل بعد.");
  const join = bubble(page).getByRole("button", { name: "ادخل عبر Google Meet" });
  await expect(join).toBeDisabled();

  state.link = true;
  await page.clock.fastForward("01:05");
  await expect(join).toBeEnabled();
  await expect(bubble(page)).toContainText("معلّمك يستعدّ للحصة.");
});

test("a cancelled lesson takes its reminder away", async ({ page }) => {
  const state = await mockFamily(page);
  await openSpaceHome(page, "en", minutesBefore(10));
  await expect(bubble(page)).toBeVisible();
  state.booked = false;
  await page.clock.fastForward("01:05");
  await expect(bubble(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
});

// The pet says it in the same way inside a planet (no frame for it in the design).
test.describe("inside a planet", () => {
  async function openMission(page: Page, title: string) {
    await page.getByRole("button", { name: /Tasks/ }).click();
    await page.getByRole("button", { name: `Start: ${title}` }).click();
  }

  async function closes(page: Page) {
    await expect(bubble(page)).toContainText("Ustadha Mariam");
    await expect(bubble(page).getByRole("button", { name: "Join on Google Meet" })).toBeEnabled();
    await bubble(page).getByRole("button", { name: "Close" }).click();
    await expect(bubble(page)).toBeHidden();
  }

  test("a story", async ({ page }) => {
    await mockFamily(page);
    await openSpaceHome(page, "en", minutesBefore(17));
    await openMission(page, "Colours of the sky");
    await expect(page).toHaveURL(/\/en\/lesson$/);
    await expect(bubble(page)).toBeHidden();
    await page.clock.fastForward("02:30");
    await closes(page);
    // The story goes on where it was.
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText("What do you do?")).toBeVisible();
  });

  test("the Manners planet, while it has no lesson yet", async ({ page }) => {
    await mockFamily(page);
    // The rocket is parked by the Manners planet, so a tap opens it.
    await page.addInitScript((child) => {
      localStorage.setItem("tibyan.home.v1", JSON.stringify({ planet: { [child]: "manners" } }));
    }, LAYLA);
    await openSpaceHome(page, "en", minutesBefore(17));
    await page
      .getByRole("button", { name: /Character/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/en\/manners$/);
    await page.clock.fastForward("02:30");
    await closes(page);
  });

  test("the Quran planet, after its notice", async ({ page }) => {
    await mockFamily(page);
    await openSpaceHome(page, "en", minutesBefore(17));
    await openMission(page, "Quran task");
    await page.getByRole("button", { name: "I understand" }).click();
    await page.clock.fastForward("02:30");
    await closes(page);
  });

  test("the placement test", async ({ page }) => {
    await mockFamily(page, { placed: false });
    // A child with no placement yet starts with the test.
    await openSpaceHome(page, "en", minutesBefore(17), "placement");
    await page.clock.fastForward("02:30");
    await closes(page);
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await expect(page.getByText("Sun", { exact: true })).toBeVisible();
  });
});
