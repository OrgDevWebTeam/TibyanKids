import { test, expect, type Page } from "@playwright/test";
import { freeSlotsIn } from "./free-slots";

// Booking a one-to-one session from a teacher's card: one pop-up with the free times, the child and a
// note for the teacher. The teacher sets the title when accepting (docs/contracts/lessons.md).
// Synthetic data: the API answers are mocked and the clock is fixed.

const LAYLA = "c00000000000000000000001";
const TEACHER = "64b000000000000000000001";
// Thursday 3 December 2026, 17:10 in Amman (UTC+3).
const NOW = new Date(Date.UTC(2026, 11, 3, 14, 10));

/** The parent's API: Layla and her teacher Mariam, free all week or at these hours. Gives back what was booked. */
async function mockParent(page: Page, hours = { start: "00:00", end: "24:00" }) {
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
    if (path === `/api/v1/children/${LAYLA}/teachers`) {
      const windows = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
        weekday,
        ...hours,
      }));
      return ok({
        bookingMinutes: 30,
        familyTimeZone: "Asia/Amman",
        teachers: [
          {
            id: TEACHER,
            name: "Mariam",
            timeZone: "Asia/Amman",
            freeSlots: freeSlotsIn(windows, NOW),
          },
        ],
      });
    }
    if (path === `/api/v1/children/${LAYLA}/bookings`) {
      if (request.method() === "POST") {
        const body = request.postDataJSON() as Record<string, unknown>;
        booked.push(body);
        return route.fulfill({
          status: 201,
          json: {
            status: "success",
            booking: {
              id: "b00000000000000000000009",
              teacherId: TEACHER,
              childId: LAYLA,
              weekday: body.weekday,
              start: body.start,
              end: "18:00",
              minutes: 30,
              timeZone: "Asia/Amman",
              topic: body.topic,
              hasMeetingLink: false,
              nextLesson: {
                date: "2026-12-03",
                startsAt: "2026-12-03T14:30:00.000Z",
                endsAt: "2026-12-03T15:00:00.000Z",
                topic: body.topic,
              },
              topics: [],
              cancelledDates: [],
            },
          },
        });
      }
      return ok({ bookings: [] });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return booked;
}

/** Signs the synthetic parent in, opens Book a one-to-one session and taps Mariam's Book. */
async function openConfirm(page: Page, locale: "en" | "ar" = "en", anyTime = false) {
  await page.clock.setFixedTime(NOW);
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page
    .getByRole("button", { name: locale === "en" ? "Start session" : "ابدأ الجلسة" })
    .click();
  // The home names the chosen child in the address first; then the test can move on.
  await page.waitForURL(/\/(en|ar)\/dashboard\?child=/);
  await page.evaluate((path) => {
    history.pushState({}, "", path);
    dispatchEvent(new PopStateEvent("popstate"));
  }, `/${locale}/dashboard/sessions/book`);
  if (anyTime) {
    await page.getByRole("button", { name: "About", exact: true }).click();
    await page.getByRole("button", { name: "Pick another time" }).click();
  } else {
    await page
      .getByRole("button", { name: locale === "en" ? "Book" : "احجز", exact: true })
      .first()
      .click();
  }
  return page.getByRole("dialog", {
    name: locale === "en" ? "Pick another time" : "اختر وقتًا آخر",
  });
}

test.describe("Booking a one-to-one session", () => {
  test("books the soonest free time with a note, and leaves the title to the teacher", async ({
    page,
  }) => {
    const booked = await mockParent(page);
    const dialog = await openConfirm(page);

    await expect(dialog).toContainText("30-minute session · Thu 3 Dec, 5:30 PM");
    await expect(dialog.getByRole("radio", { name: "Layla" })).toBeChecked();
    await expect(dialog.getByRole("textbox", { name: "Session title" })).toHaveCount(0);
    const note = dialog.getByRole("textbox", { name: /Note for the teacher/ });
    await expect(note).toHaveAttribute("maxlength", "500");
    await note.fill("Revise Surah Al-Fil with tajweed");

    await dialog.getByRole("button", { name: "Book", exact: true }).click();
    await page.waitForURL(new RegExp(`/en/dashboard/sessions\\?child=${LAYLA}$`));
    expect(booked).toHaveLength(1);
    expect(booked[0]).toMatchObject({
      teacherId: TEACHER,
      weekday: 4,
      start: "17:30",
      startsOn: "2026-12-03",
      topic: null,
      parentNote: "Revise Surah Al-Fil with tajweed",
    });
  });

  test("sends no note when the field is empty", async ({ page }) => {
    const booked = await mockParent(page);
    const dialog = await openConfirm(page);
    await dialog.getByRole("button", { name: "Book", exact: true }).click();
    await page.waitForURL(new RegExp(`/en/dashboard/sessions\\?child=${LAYLA}$`));
    expect(booked[0]).not.toHaveProperty("parentNote");
  });

  test("Pick another time asks for a whole hour, any day", async ({ page }) => {
    const booked = await mockParent(page, { start: "18:00", end: "20:00" });
    const dialog = await openConfirm(page, "en", true);
    const hour = dialog.getByRole("combobox", { name: "Your time · Thu 3 Dec" });

    // The teacher's soonest hour first, then every whole hour left that day
    await expect(hour).toHaveValue(String(18 * 60));
    await expect(hour.getByRole("option")).toHaveText([
      "6:00 PM",
      "7:00 PM",
      "8:00 PM",
      "9:00 PM",
      "10:00 PM",
      "11:00 PM",
    ]);
    await expect(dialog).not.toContainText("usual hours. Your request");

    // The hour stays from day to day, and another one can be asked for
    await dialog.getByRole("button", { name: "Sat 5 Dec" }).click();
    const saturday = dialog.getByRole("combobox", { name: "Your time · Sat 5 Dec" });
    await expect(saturday).toHaveValue(String(18 * 60));
    await expect(saturday.getByRole("option")).toHaveCount(24);
    await saturday.selectOption("9:00 AM");
    await expect(dialog).toContainText("30-minute session · Sat 5 Dec, 9:00 AM");
    await expect(dialog).toContainText("usual hours. Your request is sent");

    await dialog.getByRole("button", { name: "Book", exact: true }).click();
    await page.waitForURL(new RegExp(`/en/dashboard/sessions\\?child=${LAYLA}$`));
    expect(booked[0]).toMatchObject({ weekday: 6, start: "09:00", startsOn: "2026-12-05" });
  });

  test("reads the pop-up in Arabic", async ({ page }) => {
    await mockParent(page);
    const dialog = await openConfirm(page, "ar");
    await expect(dialog.getByRole("textbox", { name: /ملاحظة للمعلّم/ })).toHaveAttribute(
      "placeholder",
      "عن طفلكم أو عن الدرس، مثل ما ينبغي التركيز عليه",
    );
    await expect(dialog).toContainText("اختياري");
    await expect(dialog).toContainText(/لا يرى هذه الملاحظة إلا أنتم و\W?Mariam\W?\./);
    await expect(dialog.getByRole("button", { name: "احجز", exact: true })).toBeEnabled();
  });
});
