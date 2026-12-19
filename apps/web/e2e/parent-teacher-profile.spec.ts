import { test, expect, type Page } from "@playwright/test";
import { freeSlotsIn } from "./free-slots";

// The teacher's profile as a parent reads it before booking (FE-08, Figma "Parent Dashboard"
// section 14, Teacher profile (About)), from Mousa's teacher-profile contract. Synthetic data: the
// API answers are mocked. Calls the test does not answer get a 404.

const LAYLA = "c00000000000000000000001";
const TEACHER = "64b000000000000000000001";

const PROFILE = {
  id: TEACHER,
  name: "Mariam",
  honorific: "ustadha",
  nationality: "JO",
  city: "Amman",
  country: "JO",
  background: "Mariam keeps lessons short and playful.",
  ageBands: ["6-8", "9-11"],
  teaches: { quran: "Tajweed basics and short surahs", arabic: "Letters and simple stories" },
  yearsOfExperience: 8,
  subjects: ["quran", "arabic"],
  hasPhoto: false,
  experiences: [
    {
      title: "Quran teacher",
      organization: "Test centre",
      location: "",
      from: "2020-09",
      to: null,
      current: true,
      taught: "Noorani Qaida for small groups",
    },
    {
      title: "Reading circles",
      organization: "Test school",
      location: "",
      from: "2017-01",
      to: "2020-06",
      current: false,
      taught: "",
    },
  ],
  qualifications: [{ name: "Test licence", institution: "Test institute", year: 2017 }],
  updatedAt: "2026-12-11T10:00:00.000Z",
  nextFreeSlot: null,
};

/** The parent's API: Layla, her teacher Mariam with weekly hours, and Mariam's profile. */
async function mockParent(page: Page, profileStatus = 200) {
  await page.route("**/api/v1/**", async (route) => {
    const { pathname: path } = new URL(route.request().url());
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
            freeSlots: freeSlotsIn(windows, new Date()),
          },
        ],
      });
    }
    if (path === `/api/v1/children/${LAYLA}/bookings`) return ok({ bookings: [] });
    if (path === `/api/v1/children/${LAYLA}/teachers/${TEACHER}/profile`) {
      if (profileStatus !== 200)
        return route.fulfill({ status: profileStatus, json: { message: "Not found" } });
      return ok({ teacher: PROFILE });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
}

/** Signs the synthetic parent in and opens Mariam's About page from Book a session. */
async function openAbout(page: Page, locale: "en" | "ar" = "en") {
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
    .getByRole("button", { name: locale === "en" ? "About" : "نبذة", exact: true })
    .first()
    .click();
}

test.describe("Teacher profile for parents", () => {
  test("shows the teacher's nationality, subjects and history", async ({ page }) => {
    await mockParent(page);
    await openAbout(page);

    await expect(page.getByRole("heading", { level: 1, name: "Ustadha Mariam" })).toBeVisible();
    await expect(page.getByText("Amman, Jordan · Nationality: Jordanian")).toBeVisible();
    await expect(page.getByText("Ages 6–11", { exact: true })).toBeVisible();
    const background = page.getByRole("region", { name: "Background" });
    await expect(background).toContainText("Mariam keeps lessons short and playful.");

    const history = page.getByRole("region", { name: "What she has taught" });
    await expect(history.getByText("Quran teacher")).toBeVisible();
    await expect(history.getByText(/^\d+ years at .*Test centre/)).toBeVisible();
    await expect(history.getByText("Noorani Qaida for small groups")).toBeVisible();
    await expect(history.getByText(/^3 years at .*Test school/)).toBeVisible();
    const here = page.getByRole("region", { name: "What she teaches on Tibyan" });
    await expect(here.getByRole("listitem")).toHaveText([
      "ArabicLetters and simple stories · ages 6–11",
      "QuranTajweed basics and short surahs · ages 6–11",
    ]);
    // A whole day free is cut short.
    const week = page.getByRole("region", { name: "Availability this week" });
    await expect(week.getByRole("listitem").nth(1)).toContainText("+42 more");
    const papers = page.getByRole("region", { name: "Qualifications" });
    await expect(papers.getByText("Test licence")).toBeVisible();
    await expect(papers.getByText("Test institute")).toBeVisible();
    await page.evaluate(() => (document.documentElement.dataset.theme = "dark"));
    await page.screenshot({ path: test.info().outputPath("about.png"), fullPage: true });
  });

  test("keeps the header and the week when the profile cannot be read", async ({ page }) => {
    await mockParent(page, 404);
    await openAbout(page);

    await expect(page.getByRole("heading", { level: 1, name: "Mariam" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Availability this week" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Qualifications" })).toHaveCount(0);
  });

  test("reads right to left in Arabic", async ({ page }) => {
    await mockParent(page);
    await openAbout(page, "ar");

    await expect(page.getByText("الجنسية: أردنية")).toBeVisible();
    await expect(page.getByRole("heading", { name: "ما درّسته سابقًا" })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("about-ar.png"), fullPage: true });
    await expect(page.getByRole("heading", { name: "المؤهلات" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  });
});
