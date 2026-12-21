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
      const plans = ["beginner", "intermediate", "advanced"].map((level) => ({
        level,
        surah: level === "beginner" ? 112 : null,
        fromAyah: level === "beginner" ? 1 : null,
        toAyah: level === "beginner" ? 4 : null,
        ayatPerLesson: level === "beginner" ? 3 : 5,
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
        { level: "beginner", stage: "letters", items: null, updatedAt: null, options: [] },
        { level: "intermediate", stage: "words", items: null, updatedAt: null, options: WORDS },
        { level: "advanced", stage: "sentences", items: null, updatedAt: null, options: [] },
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

test("Quran shows each level's plan and saves a new one", async ({ page }) => {
  const sent = await signIn(page);
  await openPlan(page, "quran");

  await expect(page.getByRole("heading", { name: "Quran plan of each level" })).toBeVisible();
  // A plan saves on its own: the draft buttons are gone
  await expect(page.getByRole("button", { name: "Save draft" })).toHaveCount(0);
  const beginner = page.getByRole("region", { name: "Beginner" });
  await expect(beginner.getByText("Al-Ikhlas, ayat 1 to 4, 3 ayat a lesson")).toBeVisible();
  const intermediate = page.getByRole("region", { name: "Intermediate" });
  await expect(intermediate.getByText("No plan: all the app's ayat")).toBeVisible();

  await intermediate.getByRole("combobox", { name: "Ayat in a lesson" }).click();
  await page.getByRole("option", { name: "2", exact: true }).click();
  await intermediate.getByRole("button", { name: "Save plan" }).click();
  await expect(intermediate.getByText("The plan is saved.", { exact: false })).toBeVisible();
  // Saving another change keeps the level's own number of ayat, not the default
  await beginner.getByRole("button", { name: "Save plan" }).click();
  await expect(beginner.getByText("The plan is saved.", { exact: false })).toBeVisible();
  expect(sent).toContainEqual({
    path: "/api/v1/content/quran-plans/beginner",
    method: "PUT",
    body: { surah: 112, fromAyah: 1, toAyah: 4, ayatPerLesson: 3 },
  });
  expect(sent).toContainEqual({
    path: "/api/v1/content/quran-plans/intermediate",
    method: "PUT",
    body: { surah: 1, fromAyah: 1, toAyah: 7, ayatPerLesson: 2 },
  });
});

test("Arabic saves a level's words in the order chosen", async ({ page }) => {
  const sent = await signIn(page);
  await openPlan(page, "arabic");

  const intermediate = page.getByRole("region", { name: "Intermediate" });
  await expect(intermediate.getByText("No plan: all 4 words")).toBeVisible();
  await intermediate.getByRole("button", { name: "Edit the Intermediate plan" }).click();

  await intermediate.getByRole("button", { name: "Remove بَاب" }).click();
  await intermediate.getByRole("button", { name: "Move قَلَم up" }).click();
  await expect(intermediate.getByRole("button", { name: "Add بَاب" })).toBeVisible();
  await intermediate.getByRole("button", { name: "Save plan" }).click();

  await expect(intermediate.getByText("The plan is saved.", { exact: false })).toBeVisible();
  expect(sent).toContainEqual({
    path: "/api/v1/content/arabic-plans/intermediate",
    method: "PUT",
    body: { items: ["W-QALAM", "W-BAYT", "W-SHAMS"] },
  });
});

test("Arabic needs three items at least", async ({ page }) => {
  await signIn(page);
  await openPlan(page, "arabic");
  const intermediate = page.getByRole("region", { name: "Intermediate" });
  await intermediate.getByRole("button", { name: "Edit the Intermediate plan" }).click();
  await intermediate.getByRole("button", { name: "Remove بَاب" }).click();
  await intermediate.getByRole("button", { name: "Remove شَمْس" }).click();
  await expect(intermediate.getByRole("alert")).toHaveText("Choose at least 3.");
  await expect(intermediate.getByRole("button", { name: "Save plan" })).toBeDisabled();
});
