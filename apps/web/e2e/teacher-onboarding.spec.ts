import { test, expect, type Page } from "@playwright/test";

// The teacher's first setup (FE-08, Figma "tibyan v2", 6 · Onboarding): a teacher who has never
// saved a profile is sent there, goes through About you, What you teach and Time zone, and the
// profile is saved once, on "Finish setup". Synthetic data: the API answers are mocked, and calls
// the test does not answer get a 404.

const EMPTY = {
  id: "64b000000000000000000001",
  name: "Mariam Saleh",
  nationality: null,
  yearsOfExperience: null,
  subjects: [],
  experiences: [],
  qualifications: [],
  hasPhoto: false,
  updatedAt: null,
};

/** The teacher's API: a profile never saved, the settings, and what "Finish setup" sends. */
async function mockTeacher(page: Page) {
  const saved: unknown[] = [];
  let profile: object = EMPTY;
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const { pathname: path } = new URL(request.url());
    const ok = (body: object = {}) => route.fulfill({ json: { status: "success", ...body } });

    if (path === "/api/v1/auth/login") {
      return ok({
        token: "e2e-teacher-token",
        user: { id: "64b000000000000000000001", role: "teacher", name: "Mariam Saleh" },
      });
    }
    if (path === "/api/v1/teacher/profile" && request.method() === "GET") return ok({ profile });
    if (path === "/api/v1/teacher/profile" && request.method() === "PUT") {
      const body = request.postDataJSON() as object;
      saved.push(body);
      profile = { ...EMPTY, ...body, updatedAt: "2026-12-17T10:00:00.000Z" };
      return ok({ profile });
    }
    if (path === "/api/v1/teacher/settings") {
      return ok({ settings: { locale: "en", timeZone: "Asia/Amman" } });
    }
    if (path === "/api/v1/teacher/availability") {
      return ok({ availability: { timeZone: "Asia/Amman", windows: [] } });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return saved;
}

/** Signs the synthetic teacher in; the teacher's pages open the setup first. */
async function signIn(page: Page, locale = "en") {
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-teacher");
  await page.getByRole("button", { name: /Start session|ابدأ الجلسة/ }).click();
  await page.waitForURL(new RegExp(`/${locale}/teacher/onboarding$`));
}

test.describe("Teacher's onboarding", () => {
  test("sets up a new teacher's profile in four steps", async ({ page }) => {
    const saved = await mockTeacher(page);
    await signIn(page);

    // Step 1: the name from the account, and no Back.
    await expect(page.getByRole("heading", { level: 1, name: "About you" })).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "About you" })).toHaveAttribute(
      "aria-current",
      "step",
    );
    await expect(page.getByRole("button", { name: "Back" })).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Full name" })).toHaveValue("Mariam Saleh");
    await page.getByRole("combobox", { name: "Nationality" }).selectOption("JO");
    await page.getByRole("button", { name: "Continue" }).click();

    // Step 2: a subject is needed.
    await expect(page.getByRole("heading", { level: 1, name: "What you teach" })).toBeFocused();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Pick at least one subject.")).toBeVisible();
    await expect(page.getByText("Choose at least one age group.")).toBeVisible();
    await page.getByRole("button", { name: "6–8" }).click();
    await page.getByRole("button", { name: "Quran" }).click();
    await page.getByRole("textbox", { name: "Years of teaching experience" }).fill("8");
    await page.getByRole("button", { name: "Continue" }).click();

    // Step 3: the platform's time zone, read only, and the local time.
    await expect(page.getByRole("heading", { level: 1, name: "Your time zone" })).toBeVisible();
    const zone = page.getByRole("combobox", { name: "Time zone" });
    await expect(zone).toBeDisabled();
    await expect(zone).toContainText("Amman (GMT+3)");
    await expect(page.getByText(/^Your local time now: /)).toBeVisible();
    expect(saved).toEqual([]);
    await page.getByRole("button", { name: "Finish setup" }).click();

    // Step 4: saved once, the whole profile.
    await expect(page.getByRole("heading", { level: 1, name: "You’re all set" })).toBeVisible();
    expect(saved).toEqual([
      {
        name: "Mariam Saleh",
        honorific: null,
        nationality: "JO",
        city: "",
        country: null,
        background: "",
        ageBands: ["6-8"],
        teaches: { quran: "", arabic: "" },
        yearsOfExperience: 8,
        subjects: ["quran"],
        experiences: [],
        qualifications: [],
      },
    ]);
    await page.getByRole("link", { name: "Set my availability" }).click();
    await page.waitForURL(/\/en\/teacher\/availability$/);
  });

  test("needs a name, and reads right to left in Arabic", async ({ page }) => {
    await mockTeacher(page);
    await signIn(page, "ar");

    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("heading", { level: 1, name: "عنكِ" })).toBeVisible();
    await page.getByRole("textbox", { name: "الاسم الكامل" }).fill("");
    await page.getByRole("button", { name: "متابعة" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "عنكِ" })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "الاسم الكامل" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });
});
