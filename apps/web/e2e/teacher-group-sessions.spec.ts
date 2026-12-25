import { test, expect, type Page } from "@playwright/test";

// The teacher's group sessions (docs/contracts/lessons.md): Create group session on Reserved
// sessions asks for the title, the Google Meet link and the time; once the session is over, the page
// asks for its recording until it is submitted. Synthetic data: the API answers are mocked, the clock
// is fixed.

// Thursday 3 December 2026, 17:10 in Amman (UTC+3).
const NOW = new Date(Date.UTC(2026, 11, 3, 14, 10));
const MEET = "https://meet.google.com/abc-defg-hij";
const LAYLA = { id: "c00000000000000000000001", name: "Layla", nickname: null };

const group = (extra: object = {}) => ({
  id: "d00000000000000000000001",
  title: "Tajweed together",
  description: "",
  subject: "quran",
  ageBand: null,
  startsAt: "2026-12-05T13:00:00.000Z",
  endsAt: "2026-12-05T13:45:00.000Z",
  minutes: 45,
  seats: 6,
  seatsLeft: 6,
  hasMeetingLink: true,
  meetingUrl: MEET,
  status: "active",
  children: [],
  ...extra,
});
const OVER = {
  id: "d00000000000000000000002",
  title: "Short surahs",
  startsAt: "2026-12-02T13:00:00.000Z",
  endsAt: "2026-12-02T13:45:00.000Z",
  seatsLeft: 5,
  children: [LAYLA],
};
const RECORDING = {
  bytes: 2048,
  contentType: "video/mp4",
  uploadedAt: "2026-12-03T14:10:00.000Z",
  expiresAt: "2027-01-02T14:10:00.000Z",
};

async function mockTeacher(page: Page, { over = false, live = [] as object[] } = {}) {
  const now = { over, live };
  const created: Record<string, unknown>[] = [];
  const cancelled: string[] = [];
  const links: unknown[] = [];
  let uploads = 0;
  let submitted = false;
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const { pathname: path } = new URL(request.url());
    const ok = (body: object = {}) => route.fulfill({ json: { status: "success", ...body } });
    if (path === "/api/v1/auth/login") {
      return ok({
        token: "e2e-teacher-token",
        user: { id: "t1", role: "teacher", name: "Mariam" },
      });
    }
    if (path === "/api/v1/teacher/bookings") return ok({ bookings: [] });
    if (path === "/api/v1/teacher/availability") {
      return ok({
        timeZone: "Asia/Amman",
        windows: [{ weekday: 6, start: "15:00", end: "18:00" }],
      });
    }
    if (path === "/api/v1/teacher/lessons/past") return ok({ lessons: [] });
    if (path === "/api/v1/teacher/group-sessions/past") {
      const recording = uploads > 0 ? { ...RECORDING, submitted } : null;
      return ok({
        sessions: now.over ? [group({ ...OVER, recording, needsRecording: !submitted })] : [],
      });
    }
    if (path === "/api/v1/teacher/group-sessions") {
      if (request.method() === "GET") return ok({ sessions: now.live });
      created.push(request.postDataJSON() as Record<string, unknown>);
      if (created.length === 1) {
        return route.fulfill({ status: 409, json: { status: "fail", error: "link_taken" } });
      }
      now.live = [group()];
      return ok({ session: group() });
    }
    if (path.endsWith("/meeting-link")) {
      links.push(request.postDataJSON());
      if (links.length === 1) {
        return route.fulfill({ status: 409, json: { status: "fail", error: "link_taken" } });
      }
      return ok({ session: group() });
    }
    if (path.endsWith("/cancel")) {
      cancelled.push(path);
      now.live = [];
      return ok({ session: group({ status: "cancelled" }) });
    }
    if (path === `/api/v1/teacher/group-sessions/${OVER.id}/recording`) {
      uploads += 1;
      return ok({ recording: { ...RECORDING, submitted } });
    }
    if (path === `/api/v1/teacher/group-sessions/${OVER.id}/submit`) {
      submitted = true;
      return ok({ recording: { ...RECORDING, submitted } });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return { created, cancelled, links, now };
}

async function signIn(page: Page, locale: "en" | "ar" = "en", fixed = true) {
  if (fixed) await page.clock.setFixedTime(NOW);
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-teacher");
  await page
    .getByRole("button", { name: locale === "en" ? "Start session" : "ابدأ الجلسة" })
    .click();
  await page.waitForURL(/\/(en|ar)\/teacher\//);
}

async function openSessionsPage(page: Page, locale: "en" | "ar" = "en") {
  await page
    .getByRole("navigation", { name: locale === "en" ? "Teacher pages" : "صفحات المعلّم" })
    .first()
    .getByRole("link", { name: locale === "en" ? "Reserved sessions" : "الجلسات المحجوزة" })
    .click();
}

async function openSessions(page: Page, locale: "en" | "ar" = "en") {
  await signIn(page, locale);
  await openSessionsPage(page, locale);
}

test("creates a group session with its title, link and time, then cancels it", async ({ page }) => {
  const { created, cancelled } = await mockTeacher(page);
  await openSessions(page);
  await page.getByRole("button", { name: "Create group session" }).click();
  const dialog = page.getByRole("dialog", { name: "Create group session" });

  await dialog.getByRole("button", { name: "Create session" }).click();
  await expect(dialog).toContainText("Write the session’s title.");
  await expect(dialog).toContainText("The link must look like");
  await expect(dialog).toContainText("Choose the date.");
  expect(created).toHaveLength(0);

  await dialog.getByLabel("Session title").fill("Tajweed together");
  await dialog.getByLabel("Google Meet link").fill(MEET);
  await dialog.getByLabel("Date").fill("2026-12-05");
  await dialog.getByLabel("Start time").fill("16:00");
  // The first try: another session has this link
  await dialog.getByRole("button", { name: "Create session" }).click();
  await expect(dialog).toContainText("This link is already used for another session.");
  await dialog.getByRole("button", { name: "Create session" }).click();
  await expect(dialog).toBeHidden();
  expect(created[1]).toEqual({
    title: "Tajweed together",
    meetingUrl: MEET,
    // 16:00 in Amman
    startsAt: "2026-12-05T13:00:00.000Z",
    minutes: 45,
    subject: "quran",
    ageBand: null,
    seats: 6,
  });

  await expect(page.getByRole("status").filter({ hasText: "Group session created" })).toBeVisible();
  const section = page.getByRole("region", { name: "Group sessions" });
  await expect(section.getByRole("listitem")).toContainText("Sat 5 Dec · 4:00 – 4:45 PM");
  await expect(section.getByRole("listitem")).toContainText("0 of 6 seats booked");
  await expect(section.getByRole("button", { name: "Join session" })).toBeDisabled();

  await section.getByRole("button", { name: "Cancel session" }).click();
  const confirm = page.getByRole("dialog", { name: "Cancel this group session?" });
  await confirm.getByRole("button", { name: "Cancel session" }).click();
  await expect(section).toBeHidden();
  expect(cancelled).toHaveLength(1);
});

test("asks for the recording of a session that is over until it is submitted", async ({ page }) => {
  await mockTeacher(page, { over: true });
  await signIn(page);
  // Sent there from the first page, with nothing pressed
  await page.waitForURL(/\/teacher\/sessions\/group$/);
  const day = page.getByRole("region", { name: "Yesterday · Wed 2 Dec" });
  await expect(page.getByRole("heading", { name: "Short surahs" })).toBeVisible();

  // Not before the recording is in: a link, the sidebar and the browser's Back all stay here
  const stay = page.getByRole("dialog", { name: "Upload and submit the recording first" });
  const leave = [
    () => page.getByRole("link", { name: "Back to reserved sessions" }).click(),
    () => page.getByRole("link", { name: "Dashboard" }).first().click(),
    () => page.evaluate(() => window.history.back()),
    () => page.getByRole("link", { name: "Availability" }).first().click(),
  ];
  for (const attempt of leave) {
    await attempt();
    await expect(stay).toBeVisible();
    await stay.getByRole("button", { name: "Back to the upload" }).click();
    await expect(stay).toBeHidden();
    await expect(page).toHaveURL(/\/teacher\/sessions\/group$/);
  }
  // The other language is the same page
  await page.getByRole("link", { name: "العربية" }).first().click();
  await expect(page.getByText("ارفع التسجيل وأرسله أولًا")).toBeVisible();
  await page.getByRole("link", { name: "English" }).first().click();
  await expect(page.getByText("Upload and submit the recording first").first()).toBeVisible();

  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "session.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(2048) });
  await expect(page.getByText("Uploaded Thu 3 Dec")).toBeVisible();
  await expect(
    page.getByText(
      "Only the parents of the children who were in this session and Tibyan’s admins can watch it.",
    ),
  ).toBeVisible();
  // Uploaded is not submitted yet
  await page.getByRole("link", { name: "Back to reserved sessions" }).click();
  await stay.getByRole("button", { name: "Back to the upload" }).click();
  await page.getByRole("button", { name: "Submit to parents" }).click();
  await expect(page.getByRole("button", { name: "Replace video" })).toHaveCount(0);

  await page.getByRole("link", { name: "Back to reserved sessions" }).click();
  await expect(day.getByRole("listitem")).toContainText("Recording uploaded");
  await expect(page.getByText("1 group session needs its recording")).toBeHidden();
});

test("does not hold the teacher when the server takes no videos", async ({ page }) => {
  await mockTeacher(page, { over: true });
  await page.route("**/api/v1/teacher/group-sessions/*/recording", (route) =>
    route.fulfill({ status: 503, json: { status: "fail" } }),
  );
  await signIn(page);
  await expect(page.getByText("Upload and submit the recording first")).toBeVisible();
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "session.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(2048) });
  await expect(page.getByText("Session recordings are not set up yet.")).toBeVisible();
  await page.getByRole("link", { name: "Back to reserved sessions" }).click();
  await page.waitForURL(/\/teacher\/sessions\/past$/);
  // Nor sent back to it
  await expect(page.getByText("1 group session needs its recording")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/teacher\/sessions\/past$/);
});

test("a lesson comes first, and the teacher is sent to the upload once it ends", async ({
  page,
}) => {
  // On since 17:00, until 17:45; the clock runs from 17:10
  const on = group({
    startsAt: "2026-12-03T14:00:00.000Z",
    endsAt: "2026-12-03T14:45:00.000Z",
    children: [LAYLA],
    seatsLeft: 5,
  });
  const { now } = await mockTeacher(page, { over: true, live: [on] });
  await page.clock.install({ time: NOW });
  await signIn(page, "en", false);
  await openSessionsPage(page);
  await expect(page.getByText("1 group session needs its recording")).toBeVisible();
  await expect(page.getByRole("button", { name: "Join session" })).toBeEnabled();

  // The upload page can be opened, and left, meanwhile
  await page.getByRole("link", { name: "Upload recording" }).click();
  await expect(page.getByText("You have a session now")).toBeVisible();
  await page.getByRole("link", { name: "Back to reserved sessions" }).click();
  await page.waitForURL(/\/teacher\/sessions\/past$/);
  await page.waitForLoadState("networkidle");

  now.live = [];
  await page.clock.fastForward("36:00");
  await page.waitForURL(/\/teacher\/sessions\/group$/);
  await expect(page.getByText("Upload and submit the recording first")).toBeVisible();
});

for (const [size, viewport] of [
  ["computer", { width: 1280, height: 900 }],
  ["phone", { width: 390, height: 844 }],
] as const) {
  test(`a group session makes the teacher busy on Availability, in its week only (${size})`, async ({
    page,
  }) => {
    // Saturday 12 December, 4:00 to 5:30 PM
    const planned = group({
      startsAt: "2026-12-12T13:00:00.000Z",
      endsAt: "2026-12-12T14:30:00.000Z",
    });
    const { links, cancelled } = await mockTeacher(page, { live: [planned] });
    await signIn(page);
    await page
      .getByRole("navigation", { name: "Teacher pages" })
      .first()
      .getByRole("link", { name: "Availability" })
      .click();
    await page.setViewportSize(viewport);
    const phone = size === "phone";
    if (phone) await page.getByRole("button", { name: /^Sat/ }).click();
    const hour = (date: string, time: string) =>
      page.getByRole("button", {
        name: phone ? new RegExp(`^${time},`) : `Sat ${date} Dec, ${time}`,
      });
    await expect(hour("5", "4:00 PM")).toHaveAttribute("aria-pressed", "true");
    // The whole day is there
    await expect(hour("5", "12:00 AM")).toBeVisible();
    await expect(hour("5", "11:00 PM")).toBeVisible();

    await page.getByRole("button", { name: "Next week" }).click();
    await expect(
      page.getByText("7 Dec – 13 Dec 2026").or(page.getByText("7 – 13 Dec 2026")),
    ).toBeVisible();
    await expect(hour("12", "3:00 PM")).toHaveAttribute("aria-pressed", "true");
    await expect(hour("12", "5:00 PM")).toHaveAccessibleName(/group session/i);
    await page.screenshot({ path: test.info().outputPath("availability.png"), fullPage: true });
    await hour("12", "11:00 PM").scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath("scrolled.png") });
    await hour("12", "4:00 PM").click();
    const dialog = page.getByRole("dialog", { name: "Group session" });
    await expect(dialog).toContainText("Tajweed together");
    await expect(dialog).toContainText("parents can’t book a one-to-one session");
    await expect(dialog).toContainText("0 of 6 seats booked");

    // Its Google Meet link, as on a booked session
    const link = dialog.getByRole("textbox", { name: "Google Meet link" });
    await expect(link).toHaveValue("meet.google.com/abc-defg-hij");
    await link.fill("");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toContainText("Use a link that starts with meet.google.com");
    expect(links).toHaveLength(0);
    await link.fill("meet.google.com/xyz-abcd-efg");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toContainText("already used for another session");
    await page.screenshot({ path: test.info().outputPath("sheet.png") });
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Google Meet link saved")).toBeVisible();
    expect(links[1]).toEqual({ url: "https://meet.google.com/xyz-abcd-efg" });

    await hour("12", "4:00 PM").click();
    await dialog.getByRole("button", { name: "Cancel session" }).click();
    const asking = page.getByRole("dialog", { name: "Cancel this group session?" });
    await asking.getByRole("button", { name: "Cancel session" }).click();
    await expect(asking).toBeHidden();
    expect(cancelled).toHaveLength(1);
  });
}

test("the teacher cannot cancel in the last 15 minutes", async ({ page }) => {
  const soon = group({ startsAt: "2026-12-03T14:25:30.000Z", endsAt: "2026-12-03T15:10:30.000Z" });
  await mockTeacher(page, { live: [soon] });
  // The clock runs: 15 minutes and 30 seconds before the session
  await page.clock.install({ time: NOW });
  await signIn(page, "en", false);
  await openSessionsPage(page);
  const section = page.getByRole("region", { name: "Group sessions" });
  const cancel = section.getByRole("button", { name: "Cancel session" });
  await expect(cancel).toBeEnabled();
  await expect(section).toContainText("You can cancel anytime until 15 minutes before it starts.");
  await page.clock.runFor(31_000);
  await expect(cancel).toBeDisabled();
  await expect(section).toContainText("Cancellation closes 15 minutes before the session.");
});

test("a group session that is over opens its recording from Availability", async ({ page }) => {
  // A lesson that is on: the teacher is not sent to the upload page yet
  const live = group({ startsAt: "2026-12-03T14:00:00.000Z", endsAt: "2026-12-03T14:45:00.000Z" });
  await mockTeacher(page, { over: true, live: [live] });
  await signIn(page);
  await page
    .getByRole("navigation", { name: "Teacher pages" })
    .first()
    .getByRole("link", { name: "Availability" })
    .click();
  await page.getByRole("button", { name: /^Wed 2 Dec, 4:00 PM.*Recording needed/ }).click();
  const sheet = page.getByRole("dialog", { name: "Group session" });
  await expect(sheet).toContainText("Short surahs");
  await expect(sheet).toContainText("Session ended");
  await expect(sheet.getByRole("textbox")).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: "Cancel session" })).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("over.png") });
  await sheet.getByRole("link", { name: "Upload recording" }).click();
  await page.waitForURL(/\/teacher\/sessions\/group$/);
  await expect(page.getByRole("heading", { name: "Short surahs" })).toBeVisible();
});

test("is in Arabic too", async ({ page }) => {
  await mockTeacher(page);
  await openSessions(page, "ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.getByRole("button", { name: "إنشاء جلسة جماعية" }).click();
  await expect(page.getByRole("dialog", { name: "إنشاء جلسة جماعية" })).toBeVisible();
});
