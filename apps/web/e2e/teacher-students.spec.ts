import { test, expect, type Page } from "@playwright/test";

// The teacher's My students (Figma "Teacher dashboard", 12 · My students): the children assigned
// to the teacher, one child's learning context, and the page shown for a child who is not theirs.
// Synthetic data: the API answers are mocked, and calls the test does not answer get a 404.

const LAYLA = {
  id: "c00000000000000000000001",
  name: "Layla",
  nickname: null,
  level: "intermediate",
  quranLevel: 2,
  arabicLevel: null,
  current: { surah: 112, name: { en: "Al-Ikhlas", ar: "الإخلاص" }, ayah: 3 },
  lastReview: {
    surah: 112,
    name: { en: "Al-Ikhlas", ar: "الإخلاص" },
    ayah: 2,
    decision: "needs_practice",
    reviewedAt: "2026-11-30T09:00:00.000Z",
  },
  messagesSent: 2,
};
const SARA = {
  id: "c00000000000000000000002",
  name: "Sara",
  nickname: null,
  quranLevel: null,
  arabicLevel: 3,
  current: null,
  lastReview: null,
  messagesSent: 0,
};
const AYAT = [1, 2, 3, 4].map((ayah) => ({
  surah: 112,
  ayah,
  surahNameAr: "الإخلاص",
  surahNameEn: "Al-Ikhlas",
  text: "قُلْ",
}));

/** `surahs`: what the API says about Layla's surahs; Sara's teacher gives only Arabic. */
async function mockTeacher(page: Page) {
  const surahs = [
    { surah: 108, name: { en: "Al-Kawthar", ar: "الكوثر" }, ayat: 3, ayatRight: 3 },
    { surah: 112, name: { en: "Al-Ikhlas", ar: "الإخلاص" }, ayat: 4, ayatRight: 1 },
  ].map((surah) => ({ ...surah, memorized: false }));
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const ok = (body: object = {}) => route.fulfill({ json: { status: "success", ...body } });

    if (url.pathname === "/api/v1/auth/login") {
      return ok({
        token: "e2e-teacher-token",
        user: { id: "64b000000000000000000001", role: "teacher", name: "Mariam Saleh" },
      });
    }
    if (url.pathname === "/api/v1/quran/ayat") return ok({ ayat: AYAT });
    if (url.pathname === "/api/v1/teacher/children") return ok({ children: [LAYLA, SARA] });
    if (url.pathname === `/api/v1/teacher/children/${LAYLA.id}`) {
      return ok({
        child: LAYLA,
        profile: {
          lastAyah: null,
          repeatedErrors: [
            { surah: 112, ayah: 3, wordIndex: 4, code: "ERR_TAJ_MADD_SHORT", count: 2 },
            { surah: 112, ayah: 2, wordIndex: 2, code: "ERR_TAJ_QALQALA_OMIT", count: 2 },
          ],
        },
      });
    }
    if (url.pathname.startsWith(`/api/v1/teacher/children/${LAYLA.id}/memorized-surahs`)) {
      if (route.request().method() === "GET") return ok({ surahs });
      const surah = surahs.find((item) => url.pathname.endsWith(`/${item.surah}`))!;
      surah.memorized = (route.request().postDataJSON() as { memorized: boolean }).memorized;
      return ok({ surah: surah.surah, memorized: surah.memorized });
    }
    if (url.pathname === `/api/v1/teacher/children/${SARA.id}/memorized-surahs`) {
      return route.fulfill({
        status: 403,
        json: { message: "Only a teacher of the Quran", error: "not_quran_teacher" },
      });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
}

async function signIn(page: Page) {
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-teacher");
  await page.getByRole("button", { name: "Start session" }).click();
  await page.waitForURL(/\/en\/teacher\//);
}

test.describe("Teacher's My students", () => {
  test("lists the assigned children and opens one child's learning context", async ({ page }) => {
    await mockTeacher(page);
    await signIn(page);
    await page.getByRole("link", { name: "My students" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "My students" })).toBeVisible();
    await expect(page.getByText("You only see children assigned to you")).toBeVisible();
    const layla = page.getByRole("link", { name: /Open .*Layla.*’s details/ }).locator("..");
    await expect(layla.getByText("Intermediate")).toBeVisible();
    await expect(layla.getByText("Al-Ikhlas")).toBeVisible();
    await expect(layla.getByText("Needs practice · 30 Nov")).toBeVisible();
    await expect(layla.getByText("2 from you")).toBeVisible();
    const sara = page.getByRole("link", { name: /Open .*Sara.*’s details/ }).locator("..");
    await expect(sara.getByText("Not assigned yet")).toBeVisible();
    await expect(sara.getByText("Arabic")).toBeVisible();
    await expect(sara.getByText("None yet")).toHaveCount(2);
    // "Request support access" waits for its design
    await expect(page.getByText("Request support access")).toHaveCount(0);

    await layla.getByRole("link").click();
    await expect(page.getByRole("heading", { level: 1, name: "Layla" })).toBeVisible();
    await expect(page.getByText("Assigned to you · Quran")).toBeVisible();
    await expect(page.getByText("Madd, qalqalah")).toBeVisible();
    await expect(page.getByText("Al-Ikhlas (ayahs 1–4)")).toBeVisible();
    await expect(page.getByText("Needs practice · 30 Nov")).toBeVisible();
    await expect(page.getByText("Not shared with you")).toHaveCount(2);

    // A finished lesson is not given again
    await expect(page.getByRole("button", { name: "Repeat lesson" })).toHaveCount(0);

    await page.getByRole("link", { name: "Back to my students" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "My students" })).toBeVisible();
  });

  test("the Quran teacher checks the surahs a student knows by heart", async ({ page }) => {
    await mockTeacher(page);
    await signIn(page);
    await page.getByRole("link", { name: "My students" }).click();
    await page.getByRole("link", { name: /Open .*Layla.*’s details/ }).click();

    const card = page.getByRole("region", { name: "Memorized surahs" });
    const kawthar = card.getByRole("checkbox", { name: /Al-Kawthar/ });
    await expect(card.getByText("1 of 4 ayahs recited correctly")).toBeVisible();
    await kawthar.click();
    await expect(kawthar).toBeChecked();
    await expect(card.getByRole("checkbox", { name: /Al-Ikhlas/ })).not.toBeChecked();

    // It was saved, and can be taken back
    await page.getByRole("link", { name: "Back to my students" }).click();
    await page.getByRole("link", { name: /Open .*Layla.*’s details/ }).click();
    await expect(kawthar).toBeChecked();
    await kawthar.click();
    await expect(kawthar).not.toBeChecked();

    // A failed save leaves it as it was, and says so
    await page.route("**/memorized-surahs/112", (route) =>
      route.fulfill({ status: 500, json: {} }),
    );
    const ikhlas = card.getByRole("checkbox", { name: /Al-Ikhlas/ });
    await ikhlas.click();
    await expect(card.getByRole("alert")).toHaveText("Couldn’t save this. Try again.");
    await expect(ikhlas).not.toBeChecked();
  });

  test("an Arabic teacher has no surahs to check", async ({ page }) => {
    await mockTeacher(page);
    await signIn(page);
    await page.getByRole("link", { name: "My students" }).click();
    const answered = page.waitForResponse(/memorized-surahs$/);
    await page.getByRole("link", { name: /Open .*Sara.*’s details/ }).click();
    await answered;
    await expect(page.getByRole("heading", { level: 1, name: "Sara" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Memorized surahs" })).toHaveCount(0);
  });

  test("shows nothing about a child who is not assigned", async ({ page }) => {
    await mockTeacher(page);
    await signIn(page);
    await page.goto("/en/teacher/students/details");

    await expect(
      page.getByRole("heading", { level: 1, name: "You can’t see this child’s learning data" }),
    ).toBeVisible();
    await expect(page.getByText("Layla")).toHaveCount(0);
  });
});

test("edits one shared level and recovers from a failed save", async ({ page }) => {
  await mockTeacher(page);
  await signIn(page);
  await page.getByRole("link", { name: "My students" }).click();
  const edit = page.getByRole("button", { name: /Edit level for .*Sara/ });
  await expect(edit).toBeVisible();
  await edit.click();
  const select = page.getByRole("combobox", { name: "Student Level" });
  await expect(select.locator("option")).toHaveText([
    "Not assigned yet",
    "Beginner",
    "Intermediate",
    "Advanced",
  ]);
  const save = page.getByRole("button", { name: "Save", exact: true });
  await expect(save).toBeDisabled();
  await select.selectOption("advanced");
  await page.getByRole("button", { name: "Cancel" }).click();
  await edit.click();
  await expect(select).toHaveValue("");
  await select.selectOption("beginner");
  await save.click();
  await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/teacher/children/" + SARA.id + "/level", async (route) => {
    expect(route.request().method()).toBe("PATCH");
    expect(route.request().postDataJSON()).toEqual({ level: "beginner" });
    await pending;
    await route.fulfill({ json: { status: "success", level: "beginner" } });
  });
  await save.click();
  await expect(save).toBeDisabled();
  release();
  await expect(page.getByText("Level saved")).toBeVisible();
  await expect(page.getByText("Beginner", { exact: true })).toBeVisible();
  await edit.click();
  await expect(select).toHaveValue("beginner");
});
test("opens the level dialog in Arabic dark mode", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("tibyan.theme", "dark"));
  await mockTeacher(page);
  await signIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/ar/teacher/students");
  await page.getByRole("button", { name: /تعديل مستوى .*Layla/ }).click();
  await expect(page.getByRole("dialog")).toHaveCSS("direction", "rtl");
  await expect(page.locator('[data-theme="dark"]').first()).toBeAttached();
  await expect(page.getByRole("combobox")).toHaveValue("intermediate");
});
