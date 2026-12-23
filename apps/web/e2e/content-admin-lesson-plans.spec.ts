import { test, expect, type Page } from "@playwright/test";

// The Quran and Arabic plans of each level, opened from Planets Content (no design from Ola;
// docs/contracts/arabic-plan.md). Synthetic data only: the API answers are mocked, and calls the
// test does not answer get a 404.

const CONTENT_ADMIN = {
  token: "e2e-content-admin-token",
  user: { id: "e2e-content-0001", role: "content_admin", name: "Huda K." },
};

const WORDS = [
  { code: "W-BAYT", text: "بَيْت", meaning: { ar: "مكان نسكن فيه", en: "house" } },
  { code: "W-QALAM", text: "قَلَم", meaning: { ar: "نكتب به", en: "pen" } },
  { code: "W-SHAMS", text: "شَمْس", meaning: { ar: "تضيء النهار", en: "sun" } },
  { code: "W-BAB", text: "بَاب", meaning: { ar: "ندخل منه", en: "door" } },
];

const AYAT = [
  ...[1, 2, 3, 4, 5, 6, 7].map((ayah) => ({
    surah: 1,
    ayah,
    surahNameAr: "الفاتحة",
    surahNameEn: "Al-Fatiha",
    text: "",
  })),
  ...[1, 2, 3, 4].map((ayah) => ({
    surah: 112,
    ayah,
    surahNameAr: "الإخلاص",
    surahNameEn: "Al-Ikhlas",
    text: "",
  })),
];

/** Signs the synthetic content admin in; returns the plans the page sent. */
async function signIn(page: Page) {
  const sent: { path: string; method: string; body: unknown }[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    const body = request.postData() ? JSON.parse(request.postData()!) : undefined;
    if (path === "/api/v1/auth/login") {
      return route.fulfill({ json: { status: "success", ...CONTENT_ADMIN } });
    }
    if (path === "/api/v1/notifications") {
      return route.fulfill({
        json: { status: "success", unread: 0, notifications: [], next: null },
      });
    }
    if (path === "/api/v1/quran/ayat")
      return route.fulfill({ json: { status: "success", ayat: AYAT } });
    if (path === "/api/v1/content/quran-plans") {
      const beginner = [
        { surah: 112, fromAyah: 1, toAyah: 3 },
        { surah: 112, fromAyah: 4, toAyah: 4 },
      ];
      const plans = ["beginner", "intermediate", "advanced"].map((level) => ({
        level,
        days: level === "beginner" ? beginner : null,
        updatedAt: null,
      }));
      return route.fulfill({ json: { status: "success", plans } });
    }
    if (path === "/api/v1/content") {
      return route.fulfill({ json: { status: "success", items: [], total: 0, pages: 0 } });
    }
    if (path === "/api/v1/content/planets") {
      const planets = { quran: [], faith: [], character: [], story: [] };
      return route.fulfill({ json: { status: "success", planets, tasks: [] } });
    }
    if (path === "/api/v1/content/arabic-plans") {
      const plans = [
        { level: "beginner", stage: "letters", days: null, updatedAt: null, options: [] },
        { level: "intermediate", stage: "words", days: null, updatedAt: null, options: WORDS },
        { level: "advanced", stage: "sentences", days: null, updatedAt: null, options: [] },
      ];
      return route.fulfill({ json: { status: "success", plans } });
    }
    if (path.startsWith("/api/v1/content/") && path.includes("-plans/")) {
      sent.push({ path, method, body });
      return route.fulfill({ json: { status: "success", plan: { ...body, level: "x" } } });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-content");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/content$/);
  return sent;
}

/** Planets Content's "Edit plan": the type menu has no Quran or Arabic. */
async function openPlan(page: Page, planet: "quran" | "arabic") {
  await page.goto(`/en/admin/planets-content?open=${planet}`);
  await page.getByRole("link", { name: "Edit plan" }).click();
}

test("the type menu has no Quran or Arabic; Edit plan leads back to its planet", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/en/admin/content/new");
  await page.getByRole("combobox", { name: "Content type" }).click();
  await expect(page.getByRole("option")).toHaveText(["Task", "Faith", "Manners", "Story"]);

  await openPlan(page, "quran");
  await expect(page.getByRole("heading", { level: 1, name: "Quran planet" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Content type" })).toHaveCount(0);
  await page.getByRole("main").getByRole("link", { name: "Planets Content" }).click();
  await expect(page).toHaveURL(/planets-content\?open=quran$/);
});

test("Quran shows each level's days and saves a new plan day by day", async ({ page }) => {
  const sent = await signIn(page);
  await openPlan(page, "quran");

  await expect(page.getByRole("heading", { name: "Quran plan of each level" })).toBeVisible();
  // A plan saves on its own: the draft buttons are gone
  await expect(page.getByRole("button", { name: "Save draft" })).toHaveCount(0);
  const beginner = page.getByRole("region", { name: "Beginner" });
  await expect(beginner.getByText("Days: 2 · Ayat: 4")).toBeVisible();
  const intermediate = page.getByRole("region", { name: "Intermediate" });
  await expect(intermediate.getByText("No plan: all the app's ayat")).toBeVisible();

  // A new plan starts with one day; Add a day goes on from it
  await intermediate.getByRole("button", { name: "Edit the Intermediate plan" }).click();
  await intermediate.getByRole("button", { name: "Add a day" }).click();
  const day2 = intermediate.getByRole("listitem").filter({ hasText: "Day 2" });
  await day2.getByRole("combobox", { name: "To ayah" }).click();
  await page.getByRole("option", { name: "5", exact: true }).click();
  await intermediate.getByRole("button", { name: "Save plan" }).click();
  await expect(intermediate.getByText("The plan is saved.", { exact: false })).toBeVisible();
  expect(sent).toContainEqual({
    path: "/api/v1/content/quran-plans/intermediate",
    method: "PUT",
    body: {
      days: [
        { surah: 1, fromAyah: 1, toAyah: 3 },
        { surah: 1, fromAyah: 4, toAyah: 5 },
      ],
    },
  });

  // An ayah in two days cannot be saved
  await beginner.getByRole("button", { name: "Edit the Beginner plan" }).click();
  const second = beginner.getByRole("listitem").filter({ hasText: "Day 2" });
  await second.getByRole("combobox", { name: "From ayah" }).click();
  await page.getByRole("option", { name: "3", exact: true }).click();
  await expect(beginner.getByRole("alert")).toHaveText("Day 2 has an ayah of an earlier day.");
  await expect(beginner.getByRole("button", { name: "Save plan" })).toBeDisabled();
});

test("Arabic saves a level's words day by day", async ({ page }) => {
  const sent = await signIn(page);
  await openPlan(page, "arabic");

  const intermediate = page.getByRole("region", { name: "Intermediate" });
  await expect(intermediate.getByText("No plan: all 4 words, 5 a day")).toBeVisible();
  await intermediate.getByRole("button", { name: "Edit the Intermediate plan" }).click();

  await intermediate.getByRole("button", { name: "Remove بَاب" }).click();
  await intermediate.getByRole("button", { name: "Move قَلَم up" }).click();
  // A second day, filled with the word taken out of the first
  await intermediate.getByRole("button", { name: "Add a day" }).click();
  await expect(intermediate.getByRole("heading", { name: "Add to day 2" })).toBeVisible();
  await intermediate.getByRole("button", { name: "Add بَاب" }).click();
  await intermediate.getByRole("button", { name: "Save plan" }).click();

  await expect(intermediate.getByText("The plan is saved.", { exact: false })).toBeVisible();
  expect(sent).toContainEqual({
    path: "/api/v1/content/arabic-plans/intermediate",
    method: "PUT",
    body: { days: [["W-QALAM", "W-BAYT", "W-SHAMS"], ["W-BAB"]] },
  });
});

test("Arabic needs three items at least, and no empty day", async ({ page }) => {
  await signIn(page);
  await openPlan(page, "arabic");
  const intermediate = page.getByRole("region", { name: "Intermediate" });
  await intermediate.getByRole("button", { name: "Edit the Intermediate plan" }).click();
  await intermediate.getByRole("button", { name: "Add a day" }).click();
  await expect(intermediate.getByRole("alert")).toHaveText("Day 2 has nothing in it yet.");
  await intermediate.getByRole("button", { name: "Remove Day 2" }).click();
  await intermediate.getByRole("button", { name: "Remove بَاب" }).click();
  await intermediate.getByRole("button", { name: "Remove شَمْس" }).click();
  await expect(intermediate.getByRole("alert")).toHaveText("Choose at least 3.");
  await expect(intermediate.getByRole("button", { name: "Save plan" })).toBeDisabled();
});
