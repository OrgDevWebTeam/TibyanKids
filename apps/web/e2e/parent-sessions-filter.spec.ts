import { test, expect, type Page } from "@playwright/test";
import { freeSlotsIn } from "./free-slots";

// The filter of Book a one-to-one session (Figma "Parent Dashboard", 14 · Sessions: Filter open,
// the lists open, and Date and time picker open) and the teacher cards' details. Synthetic data:
// the API answers are mocked and the clock is fixed.

const LAYLA = "c00000000000000000000001";
// Thursday 3 December 2026, 17:10 in Amman (UTC+3).
const NOW = new Date(Date.UTC(2026, 11, 3, 14, 10));

const TEACHERS = [
  {
    id: "64b000000000000000000001",
    name: "Mariam Test",
    honorific: "ustadha",
    city: "Amman",
    ageBands: ["6-8", "9-11"],
    nationality: "JO",
    yearsOfExperience: 8,
    subjects: ["quran", "arabic"],
    windows: [{ weekday: 5, start: "09:00", end: "10:00" }],
  },
  {
    id: "64b000000000000000000002",
    name: "Huda Test",
    nationality: "EG",
    yearsOfExperience: 5,
    subjects: ["arabic"],
    windows: [
      { weekday: 5, start: "17:00", end: "18:00" },
      { weekday: 6, start: "13:00", end: "14:00" },
    ],
  },
  // No profile yet.
  {
    id: "64b000000000000000000003",
    name: "Noor Test",
    windows: [{ weekday: 5, start: "17:00", end: "18:00" }],
  },
].map(({ windows, ...teacher }) => ({
  ...teacher,
  timeZone: "Asia/Amman",
  freeSlots: freeSlotsIn(windows, NOW),
}));

async function openBook(page: Page, locale: "en" | "ar" = "en", familyTimeZone = "Asia/Amman") {
  const booked: Record<string, unknown>[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const { pathname: path } = new URL(request.url());
    const ok = (body: object = {}) => route.fulfill({ json: { status: "success", ...body } });
    if (path === "/api/v1/auth/login") {
      return ok({
        token: "e2e-parent-token",
        user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
        family: { id: "f00000000000000000000001" },
      });
    }
    if (path === "/api/v1/children") {
      return ok({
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
      });
    }
    if (path.startsWith("/api/v1/consents/"))
      return ok({ consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }] });
    if (path === `/api/v1/children/${LAYLA}/teachers`)
      return ok({ bookingMinutes: 30, familyTimeZone, teachers: TEACHERS });
    if (path === `/api/v1/children/${LAYLA}/bookings`) {
      if (request.method() !== "POST") return ok({ bookings: [] });
      booked.push(request.postDataJSON() as Record<string, unknown>);
      return route.fulfill({ status: 409, json: { message: "This time is already taken" } });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });

  await page.clock.setFixedTime(NOW);
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page
    .getByRole("button", { name: locale === "en" ? "Start session" : "ابدأ الجلسة" })
    .click();
  await page.waitForURL(/\/(en|ar)\/dashboard\?child=/);
  await page.evaluate((path) => {
    history.pushState({}, "", path);
    dispatchEvent(new PopStateEvent("popstate"));
  }, `/${locale}/dashboard/sessions/book`);
  await expect(page.getByRole("heading", { name: "Mariam Test" })).toBeVisible();
  return booked;
}

const card = (page: Page, name: string) =>
  page.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });

test.describe("Book a one-to-one session: the filter", () => {
  test("shows the teachers' details, and the next free time without them", async ({ page }) => {
    await openBook(page);
    await expect(page.getByRole("heading", { name: "Showing all 3 teachers" })).toBeVisible();
    await expect(card(page, "Mariam Test")).toContainText(/8 years teaching experience · .*Amman/);
    await expect(card(page, "Ustadha Mariam Test")).toContainText("Teaches ages 6–11");
    await page.evaluate(() => (document.documentElement.dataset.theme = "dark"));
    await page.screenshot({ path: test.info().outputPath("cards.png"), fullPage: true });
    await expect(card(page, "Mariam Test")).toContainText("Jordanian");
    await expect(card(page, "Mariam Test").getByRole("listitem")).toHaveText(["Arabic", "Quran"]);
    await expect(card(page, "Noor Test")).toContainText("Next free time: Fri 4 Dec, 5:00 PM");
  });

  test("counts as the parent chooses, and changes the list with Show", async ({ page }) => {
    await openBook(page);
    const header = page.getByRole("button", { name: "Filter", exact: true });
    await header.click();
    await expect(header).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText("3 teachers match your filter")).toBeVisible();

    // By the mouse, then by the keys.
    await page.getByRole("combobox", { name: "Subject" }).click();
    await page.getByRole("option", { name: "Arabic" }).click();
    await expect(page.getByText("2 teachers match your filter")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Showing all 3 teachers" })).toBeVisible();
    const nationality = page.getByRole("combobox", { name: "Nationality" });
    await nationality.press("Enter");
    await nationality.press("End");
    await nationality.press("Enter");
    await expect(nationality).toContainText("Egyptian");

    await page.getByRole("button", { name: "Show 1 teacher" }).click();
    await expect(page.getByRole("heading", { name: "Showing 1 teacher" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Huda Test" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Mariam Test" })).toHaveCount(0);
    await expect(header).toBeFocused();

    await header.click();
    await page.getByRole("combobox", { name: "Teacher" }).click();
    await page.getByRole("option", { name: "Mariam Test" }).click();
    await expect(page.getByRole("button", { name: "Show 0 teachers" })).toBeDisabled();
    await page.getByRole("button", { name: "Clear all" }).click();
    await expect(page.getByRole("heading", { name: "Showing all 3 teachers" })).toBeVisible();
  });

  test("books the day, the time and the subject of the filter", async ({ page }) => {
    const booked = await openBook(page);
    await page.getByRole("button", { name: "Filter", exact: true }).click();
    await page.getByRole("button", { name: /^Date and time/ }).click();
    // Nobody teaches on a Sunday.
    await expect(page.getByRole("button", { name: "Sun 6 Dec" })).toBeDisabled();
    await page.getByRole("button", { name: "Fri 11 Dec" }).click();
    await expect(page.getByText("Free times on Fri 11 Dec")).toBeVisible();
    await expect(page.getByRole("group", { name: "Afternoon" })).toHaveCount(0);
    await page.getByRole("group", { name: "Evening" }).getByText("5:30 PM").click();
    await expect(page.getByText("2 teachers match your filter")).toBeVisible();
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page.getByRole("button", { name: /^Date and time/ })).toContainText(
      "Fri 11 Dec · 5:30 PM",
    );
    await page.getByRole("button", { name: "Show 2 teachers" }).click();

    await card(page, "Huda Test").getByRole("button", { name: "Book" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("30-minute session · Fri 11 Dec, 5:30 PM");
    await dialog.getByRole("button", { name: "Book", exact: true }).click();
    await expect(dialog).toContainText("This time was just taken.");
    expect(booked[0]).toMatchObject({ weekday: 5, start: "17:30", subject: "arabic" });
  });

  test("shows the family's time, and books the teacher's", async ({ page }) => {
    const booked = await openBook(page, "en", "America/New_York");
    // Friday 5:00 PM in Amman is Friday 9:00 AM in New York.
    const noor = card(page, "Noor Test");
    await expect(noor).toContainText("Next free time: Fri 4 Dec, 9:00 AM");
    await noor.getByRole("button", { name: "Book", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("30-minute session · Fri 4 Dec, 9:00 AM");
    await dialog.getByRole("button", { name: "Book", exact: true }).click();
    await expect(dialog).toContainText("This time was just taken.");
    expect(booked[0]).toMatchObject({ weekday: 5, start: "17:00" });
  });

  test("asks Quran or Arabic of a teacher of both, and sends a note", async ({ page }) => {
    const booked = await openBook(page);
    await card(page, "Mariam Test").getByRole("button", { name: "Book", exact: true }).click();
    const dialog = page.getByRole("dialog");
    const subject = dialog.getByRole("group", { name: "Subject" });
    const book = dialog.getByRole("button", { name: "Book", exact: true });
    await book.click();
    await expect(subject.getByRole("alert")).toHaveText("Choose Quran or Arabic.");
    expect(booked).toHaveLength(0);
    await subject.getByText("Arabic", { exact: true }).click();
    await expect(subject.getByRole("alert")).toHaveCount(0);
    await dialog.getByRole("textbox", { name: /Note for the teacher/ }).fill("Shy at first. ");
    await dialog.screenshot({ path: test.info().outputPath("subject-note.png") });
    await book.click();
    await expect(dialog).toContainText("This time was just taken.");
    expect(booked[0]).toMatchObject({ subject: "arabic", parentNote: "Shy at first." });
  });

  test("does not ask the subject of a teacher of one", async ({ page }) => {
    const booked = await openBook(page);
    await card(page, "Huda Test").getByRole("button", { name: "Book", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("group", { name: "Subject" })).toHaveCount(0);
    await dialog.getByRole("button", { name: "Book", exact: true }).click();
    await expect(dialog).toContainText("This time was just taken.");
    expect(booked[0]).toMatchObject({ subject: "arabic" });
    expect(booked[0]).not.toHaveProperty("parentNote");
  });

  for (const [locale, width] of [
    ["en", 1440],
    ["ar", 1440],
    ["ar", 390],
  ] as const) {
    test(`fits the page: ${locale}, ${width}px`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 1300 });
      await openBook(page, locale);
      const filter = page.getByRole("button", { name: locale === "en" ? "Filter" : "تصفية" });
      await filter.click();
      await page.getByRole("combobox").nth(1).click();
      await page.screenshot({ path: info.outputPath("list.png") });
      await page.keyboard.press("Escape");
      await page
        .getByRole("button", { name: locale === "en" ? /^Date and time/ : /^التاريخ والوقت/ })
        .click();
      await page.locator("table button:enabled").first().click();
      await page.screenshot({ path: info.outputPath("picker.png"), fullPage: true });
      await page.evaluate(() => (document.documentElement.dataset.theme = "dark"));
      await page.screenshot({ path: info.outputPath("dark.png"), fullPage: true });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBe(0);
    });
  }
});
