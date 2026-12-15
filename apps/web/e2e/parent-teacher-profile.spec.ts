import { test, expect, type Page } from "@playwright/test";

// The teacher's profile as a parent reads it before booking (FE-08, Figma "Parent Dashboard"
// section 14, Teacher profile (About)), from Mousa's teacher-profile contract. Synthetic data: the
// API answers are mocked. Calls the test does not answer get a 404.

const LAYLA = "c00000000000000000000001";
const TEACHER = "64b000000000000000000001";

const PROFILE = {
  id: TEACHER,
  name: "Mariam",
  timeZone: "Asia/Amman",
  city: "Amman",
  country: "JO",
  nationality: "JO",
  languages: ["ar", "en"],
  subjects: [
    { subject: "quran", description: "" },
    { subject: "arabic", description: "" },
  ],
  bio: "Teaching children for eight years, with short and playful lessons.",
  experiences: [
    { title: "Quran teacher", place: "Test centre", from: "2020-09", to: null, current: true },
    {
      title: "Reading circles",
      place: "Test school",
      from: "2017-01",
      to: "2020-06",
      current: false,
    },
  ],
  qualifications: [{ name: "Test licence", institution: "Test institute" }],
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
        teachers: [{ id: TEACHER, name: "Mariam", timeZone: "Asia/Amman", windows, taken: [] }],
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
  test("shows the teacher's country, nationality, subjects, background and history", async ({
    page,
  }) => {
    await mockParent(page);
    await openAbout(page);

    await expect(page.getByRole("heading", { level: 1, name: "Mariam" })).toBeVisible();
    await expect(page.getByText("Jordan · Nationality: Jordan")).toBeVisible();
    // Ola (11/12): no city on the profile.
    await expect(page.getByText("Amman")).toHaveCount(0);
    await expect(page.getByText("Quran", { exact: true })).toBeVisible();
    await expect(page.getByText("Arabic", { exact: true })).toBeVisible();

    await expect(page.getByRole("heading", { name: "Background" })).toBeVisible();
    await expect(page.getByText(PROFILE.bio)).toBeVisible();
    const history = page.getByRole("region", { name: "Teaching experience" });
    await expect(history.getByText("Quran teacher")).toBeVisible();
    await expect(history.getByText("Test centre · Sep 2020 – Present")).toBeVisible();
    await expect(history.getByText("Test school · Jan 2017 – Jun 2020")).toBeVisible();
    const papers = page.getByRole("region", { name: "Qualifications" });
    await expect(papers.getByText("Test licence")).toBeVisible();
    await expect(papers.getByText("Test institute")).toBeVisible();
  });

  test("keeps the header and the week when the profile cannot be read", async ({ page }) => {
    await mockParent(page, 404);
    await openAbout(page);

    await expect(page.getByRole("heading", { level: 1, name: "Mariam" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Availability this week" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Background" })).toHaveCount(0);
  });

  test("reads right to left in Arabic", async ({ page }) => {
    await mockParent(page);
    await openAbout(page, "ar");

    await expect(page.getByText("الأردن · الجنسية: الأردن")).toBeVisible();
    await expect(page.getByRole("heading", { name: "نبذة" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "المؤهلات" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  });
});
