import { test, expect, type Page } from "@playwright/test";

// The teacher's own profile (FE-08, Figma "tibyan v2", 1 · Profile): View, Edit with the item
// forms, Empty sections and Saved, on Mousa's teacher-profile contract (v1.2). Synthetic data: the API
// answers are mocked, and calls the test does not answer get a 404.

const PROFILE = {
  id: "64b000000000000000000001",
  name: "Mariam",
  nationality: "JO",
  honorific: null as string | null,
  city: "",
  country: null as string | null,
  background: "",
  ageBands: ["6-8"],
  teaches: { quran: "", arabic: "" },
  yearsOfExperience: 8,
  subjects: ["arabic", "quran"],
  hasPhoto: false,
  experiences: [
    {
      title: "Reading circles",
      organization: "Test school",
      location: "",
      from: "2016-09",
      to: "2018-06",
      current: false,
      taught: "",
    },
    {
      title: "Arabic teacher",
      organization: "Test centre",
      location: "Test city",
      from: "2018-09",
      to: "2023-12",
      current: false,
      taught: "Early reading for small groups.",
    },
  ],
  qualifications: [
    { name: "Test licence", institution: "Test institute", year: 2017 },
    { name: "Test diploma", institution: "Test college", year: 2019 },
  ],
  updatedAt: "2026-12-11T10:00:00.000Z",
};

type Profile =
  | typeof PROFILE
  | (Omit<typeof PROFILE, "experiences" | "qualifications"> & {
      experiences: unknown[];
      qualifications: unknown[];
    });

/** The teacher's API: the profile, and what Save changes sends (or a failure). */
async function mockTeacher(page: Page, profile: Profile = PROFILE, saveStatus = 200) {
  const saved: unknown[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const { pathname: path } = new URL(request.url());
    const ok = (body: object = {}) => route.fulfill({ json: { status: "success", ...body } });

    if (path === "/api/v1/auth/login") {
      return ok({
        token: "e2e-teacher-token",
        user: { id: PROFILE.id, role: "teacher", name: "Mariam" },
      });
    }
    if (path === "/api/v1/teacher/profile" && request.method() === "GET") {
      return ok({ profile });
    }
    if (path === "/api/v1/teacher/profile" && request.method() === "PUT") {
      const body = request.postDataJSON() as object;
      saved.push(body);
      if (saveStatus !== 200) return route.fulfill({ status: saveStatus, json: { message: "No" } });
      return ok({ profile: { ...profile, ...body, updatedAt: "2026-12-12T10:00:00.000Z" } });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return saved;
}

/** Signs the synthetic teacher in, then opens Profile from the sidebar. */
async function openProfile(page: Page, locale: "en" | "ar" = "en") {
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-teacher");
  await page
    .getByRole("button", { name: locale === "en" ? "Start session" : "ابدأ الجلسة" })
    .click();
  await page.waitForURL(/\/(en|ar)\/teacher\//);
  await page
    .getByRole("navigation", { name: locale === "en" ? "Teacher pages" : "صفحات المعلّم" })
    .first()
    .getByRole("link", { name: locale === "en" ? "Profile" : "الملف الشخصي" })
    .click();
  await page.waitForURL(/\/teacher\/profile$/);
}

test.describe("Teacher's own profile", () => {
  test("shows what parents read, most recent post first", async ({ page }) => {
    await mockTeacher(page);
    await openProfile(page);

    await expect(page.getByRole("heading", { level: 1, name: "Your profile" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Mariam" })).toBeVisible();
    await expect(page.getByText("Nationality: Jordan")).toBeVisible();
    await expect(page.getByText("Teaches")).toBeVisible();
    await expect(page.getByText("years teaching")).toBeVisible();

    const posts = page.getByRole("region", { name: "Experience" }).getByRole("listitem");
    await expect(posts).toHaveCount(2);
    await expect(posts.nth(0)).toContainText("Arabic teacher");
    await expect(posts.nth(0)).toContainText("Test centre");
    await expect(posts.nth(0)).toContainText("Sep 2018 – Dec 2023 · 5 yrs 4 mos");
    await expect(posts.nth(0)).toContainText("Test city");
    await expect(posts.nth(0)).toContainText("Early reading for small groups.");
    await expect(posts.nth(1)).toContainText("Sep 2016 – Jun 2018 · 1 yr 10 mos");
    const papers = page.getByRole("region", { name: "Qualifications" });
    await expect(papers.getByText("Test licence")).toBeVisible();
    await expect(papers.getByText("Test institute")).toBeVisible();
    await expect(papers.getByText("2017")).toBeVisible();
    await expect(papers.getByText("Qualified to teach")).toHaveCount(0);
  });

  test("edits the details and the lists, then saves the whole profile", async ({ page }) => {
    const saved = await mockTeacher(page);
    await openProfile(page);
    await page.getByRole("button", { name: "Edit profile" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Edit profile" })).toBeVisible();

    await page.getByLabel("Full name").fill("Mariam Saleh");
    await page.getByLabel("Nationality").selectOption("SA");
    await page.getByLabel("Years of teaching experience").fill("9");
    await page.getByLabel("What parents call you").selectOption("ustadha");
    await page.getByLabel("Country you live in").selectOption("JO");
    await page.getByLabel("City").fill("Amman ");
    // At least one age band is needed.
    await page.getByRole("button", { name: "6–8", pressed: true }).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Choose at least one age group.")).toBeVisible();
    await page.getByRole("button", { name: "6–8" }).click();
    await page.getByRole("button", { name: "9–11" }).click();
    await page.getByLabel("About you").fill("Short and playful lessons.");
    await page.getByLabel("What you teach in Arabic").fill("Letters and simple stories");
    await page.screenshot({ path: test.info().outputPath("edit.png"), fullPage: true });
    await page.getByRole("button", { name: "Quran", pressed: true }).click();
    await expect(page.getByRole("button", { name: "Quran", pressed: false })).toBeVisible();

    // A new post: the form says what is missing before it adds anything.
    await page.getByRole("button", { name: "Add experience" }).click();
    const form = page.getByRole("form", { name: "Add experience" });
    await expect(form.getByLabel("Job title")).toBeFocused();
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByText("Fill this in.")).toHaveCount(2);
    await expect(form.getByText("Choose the month and year.")).toHaveCount(2);
    await form.getByLabel("Job title").fill("Quran teacher");
    await form.getByLabel("School or organization").fill("Tibyan Kids");
    await form.getByLabel("Start date").fill("2024-01");
    await form.getByLabel("I still teach here").check();
    await expect(form.getByLabel("End date")).toBeDisabled();
    await form.getByLabel("Place").fill("Online");
    await form.getByLabel("What you taught").fill("Short surahs");
    await expect(form.getByText("12/200")).toBeVisible();
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form).toHaveCount(0);

    const posts = page.getByRole("region", { name: "Experience" }).getByRole("listitem");
    await expect(posts).toHaveCount(3);
    await expect(posts.nth(0)).toContainText("Quran teacher");
    await expect(posts.nth(0)).toContainText("Jan 2024 – Present");

    // Edit a qualification in place, then remove the other one.
    const papers = page.getByRole("region", { name: "Qualifications" });
    await papers.getByRole("button", { name: /^Edit this qualification: .*Test licence/ }).click();
    const paper = page.getByRole("form", { name: "Edit qualification" });
    await paper.getByLabel("Institution").fill("Test academy");
    await paper.getByLabel("Year").fill("2018");
    await paper.getByRole("button", { name: "Save" }).click();
    await papers
      .getByRole("button", { name: /^Remove this qualification: .*Test diploma/ })
      .click();
    // One qualification left (each row also lists its subjects, so count the rows' Edit buttons).
    await expect(papers.getByRole("button", { name: /^Edit this qualification/ })).toHaveCount(1);

    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Profile saved" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Your profile" })).toBeVisible();
    await expect(page.getByText("Nationality: Saudi Arabia")).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "Ustadha Mariam Saleh" }),
    ).toBeVisible();
    await expect(page.getByText("Amman, Jordan")).toBeVisible();
    await expect(page.getByText("Ages 6–11")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("view.png"), fullPage: true });

    expect(saved).toEqual([
      {
        name: "Mariam Saleh",
        honorific: "ustadha",
        nationality: "SA",
        city: "Amman",
        country: "JO",
        background: "Short and playful lessons.",
        ageBands: ["6-8", "9-11"],
        teaches: { quran: "", arabic: "Letters and simple stories" },
        yearsOfExperience: 9,
        subjects: ["arabic"],
        experiences: [
          {
            title: "Quran teacher",
            organization: "Tibyan Kids",
            location: "Online",
            from: "2024-01",
            to: null,
            current: true,
            taught: "Short surahs",
          },
          PROFILE.experiences[1],
          PROFILE.experiences[0],
        ],
        qualifications: [
          {
            name: "Test licence",
            institution: "Test academy",
            year: 2018,
          },
        ],
      },
    ]);
  });

  test("keeps the changes on the page when saving fails", async ({ page }) => {
    await mockTeacher(page, PROFILE, 500);
    await openProfile(page);
    await page.getByRole("button", { name: "Edit profile" }).click();
    await page.getByLabel("Nationality").selectOption("EG");
    await page.getByRole("button", { name: "Save changes" }).click();

    await expect(page.getByText("We couldn’t save your profile.", { exact: false })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Edit profile" })).toBeVisible();
    await expect(page.getByLabel("Nationality")).toHaveValue("EG");
  });

  test("asks for the name and whole years before saving", async ({ page }) => {
    const saved = await mockTeacher(page);
    await openProfile(page);
    await page.getByRole("button", { name: "Edit profile" }).click();
    await page.getByLabel("Full name").fill(" ");
    await page.getByLabel("Years of teaching experience").fill("2.5");
    await page.getByRole("button", { name: "Save changes" }).click();

    await expect(page.getByLabel("Full name")).toBeFocused();
    await expect(page.getByText("Fill this in.")).toBeVisible();
    await expect(page.getByText("Use a whole number from 0 to 60.")).toBeVisible();
    expect(saved).toEqual([]);
  });

  test("invites a new teacher to add their first post", async ({ page }) => {
    await mockTeacher(page, {
      ...PROFILE,
      nationality: null,
      yearsOfExperience: null,
      subjects: [],
      experiences: [],
      qualifications: [],
    });
    await openProfile(page);

    await expect(page.getByRole("heading", { name: "No experience added yet" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "No qualifications added yet" })).toBeVisible();
    await page.getByRole("button", { name: "Add experience" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Edit profile" })).toBeVisible();
    await expect(page.getByRole("form", { name: "Add experience" })).toBeVisible();
  });

  test("reads right to left in Arabic", async ({ page }) => {
    await mockTeacher(page);
    await openProfile(page, "ar");

    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("heading", { level: 1, name: "ملفك الشخصي" })).toBeVisible();
    await expect(page.getByText("الجنسية: الأردن")).toBeVisible();
    await expect(page.getByText("سبتمبر 2018 – ديسمبر 2023 · 5 سنوات و4 أشهر")).toBeVisible();
  });
});
