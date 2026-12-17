import { test, expect, type Page } from "@playwright/test";
import { freeSlotsIn } from "./free-slots";

// Booking a one-to-one session with its title (Figma "Parent Dashboard", 14 · Sessions: Confirm
// booking · Teacher chooses title, and Title written). The parent writes what the lesson is about,
// or leaves it to the teacher; the API keeps it as the booking's `topic` (docs/contracts/lessons.md).
// Synthetic data: the API answers are mocked and the clock is fixed.

const LAYLA = "c00000000000000000000001";
const TEACHER = "64b000000000000000000001";
// Thursday 3 December 2026, 17:10 in Amman (UTC+3).
const NOW = new Date(Date.UTC(2026, 11, 3, 14, 10));

/** The parent's API: Layla and her teacher Mariam, free all week. Gives back what was booked. */
async function mockParent(page: Page) {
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
        start: "00:00",
        end: "24:00",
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
async function openConfirm(page: Page, locale: "en" | "ar" = "en") {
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
  await page
    .getByRole("button", { name: locale === "en" ? "Book" : "احجز", exact: true })
    .first()
    .click();
  return page.getByRole("dialog", {
    name: locale === "en" ? "Confirm your booking" : "تأكيد الحجز",
  });
}

test.describe("Booking with a session title", () => {
  test("leaves the title to the teacher until the parent writes one", async ({ page }) => {
    const booked = await mockParent(page);
    const dialog = await openConfirm(page);

    // Teacher chooses title: the box is ticked and the field is off.
    await expect(dialog).toContainText(/Title\s*Teacher will choose/);
    const field = dialog.getByRole("textbox", { name: "Session title" });
    await expect(field).toBeDisabled();
    await expect(field).toHaveAttribute("placeholder", "e.g. Revise Surah Al-Fil");
    await expect(dialog).toContainText("Optional");
    await expect(dialog).toContainText(
      /The teacher sets the title from \W?Layla\W?’s level and learning gaps\./,
    );
    const choose = dialog.getByRole("checkbox", { name: "Let the teacher choose the title" });
    await expect(choose).toBeChecked();

    // Title written: Title shows it as it is typed.
    await choose.uncheck();
    await expect(field).toBeEnabled();
    await expect(dialog).toContainText(
      "Tell the teacher what to focus on. Leave it empty and the teacher sets it.",
    );
    await field.fill("Revise Surah Al-Fil with tajweed");
    await expect(dialog).toContainText(/Title\s*Revise Surah Al-Fil with tajweed/);
    await expect(field).toHaveAttribute("maxlength", "100");

    await dialog.getByRole("button", { name: "Book", exact: true }).click();
    await page.waitForURL(new RegExp(`/en/dashboard/sessions\\?child=${LAYLA}$`));
    expect(booked).toHaveLength(1);
    expect(booked[0]).toMatchObject({
      teacherId: TEACHER,
      topic: "Revise Surah Al-Fil with tajweed",
    });
  });

  test("sends no title when the box stays ticked or the field is empty", async ({ page }) => {
    const booked = await mockParent(page);
    const dialog = await openConfirm(page);

    // Written, then ticked again: the teacher chooses after all.
    const choose = dialog.getByRole("checkbox", { name: "Let the teacher choose the title" });
    await choose.uncheck();
    await dialog.getByRole("textbox", { name: "Session title" }).fill("Letters");
    await choose.check();
    await expect(dialog).toContainText(/Title\s*Teacher will choose/);

    await dialog.getByRole("button", { name: "Book", exact: true }).click();
    await page.waitForURL(new RegExp(`/en/dashboard/sessions\\?child=${LAYLA}$`));
    expect(booked[0]).toMatchObject({ topic: null });
  });

  test("reads the title texts in Arabic", async ({ page }) => {
    await mockParent(page);
    const dialog = await openConfirm(page, "ar");

    await expect(dialog).toContainText("يختاره المعلّم");
    await expect(dialog.getByRole("textbox", { name: "عنوان الحصة" })).toHaveAttribute(
      "placeholder",
      "مثلًا: مراجعة سورة الفيل",
    );
    await expect(dialog).toContainText("اختياري");
    await expect(dialog).toContainText(
      /يحدّد المعلّم العنوان حسب مستوى \W?Layla\W? والمهارات التي تحتاج إلى دعم\./,
    );
    await dialog.getByRole("checkbox", { name: "دعوا المعلّم يختار العنوان" }).uncheck();
    await expect(dialog).toContainText(
      "أخبروا المعلّم بما يركّز عليه. إن تركتموه فارغًا يحدّده المعلّم.",
    );
  });
});
