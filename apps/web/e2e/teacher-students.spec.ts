import { test, expect, type Page } from "@playwright/test";

// The teacher's My students (Figma "Teacher dashboard", 12 · My students): the children assigned
// to the teacher, one child's learning context, and the page shown for a child who is not theirs.
// Synthetic data: the API answers are mocked, and calls the test does not answer get a 404.

const LAYLA = {
  id: "c00000000000000000000001",
  name: "Layla",
  nickname: null,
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

async function mockTeacher(page: Page) {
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
    // "Repeat lesson": the last lesson waits for Layla
    if (url.pathname === `/api/v1/teacher/children/${LAYLA.id}/quran-lessons/repeat`) {
      return route.fulfill({ status: 201, json: { status: "success", lesson: {} } });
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
    const layla = page.getByRole("link", { name: /Open .*Layla.*’s details/ });
    await expect(layla.getByText("Juz’ Amma · Level 2")).toBeVisible();
    await expect(layla.getByText("Al-Ikhlas")).toBeVisible();
    await expect(layla.getByText("Needs practice · 30 Nov")).toBeVisible();
    await expect(layla.getByText("2 from you")).toBeVisible();
    const sara = page.getByRole("link", { name: /Open .*Sara.*’s details/ });
    await expect(sara.getByText("Letters · Stage 3")).toBeVisible();
    await expect(sara.getByText("Arabic")).toBeVisible();
    await expect(sara.getByText("None yet")).toHaveCount(2);
    // "Request support access" waits for its design
    await expect(page.getByText("Request support access")).toHaveCount(0);

    await layla.click();
    await expect(page.getByRole("heading", { level: 1, name: "Layla" })).toBeVisible();
    await expect(page.getByText("Assigned to you · Quran")).toBeVisible();
    await expect(page.getByText("Madd, qalqalah")).toBeVisible();
    await expect(page.getByText("Al-Ikhlas (ayahs 1–4)")).toBeVisible();
    await expect(page.getByText("Needs practice · 30 Nov")).toBeVisible();
    await expect(page.getByText("Not shared with you")).toHaveCount(2);

    // Only the teacher can give a finished lesson again
    await page.getByRole("button", { name: "Repeat lesson" }).click();
    await expect(
      page.getByText("The last lesson opens again the next time the child comes."),
    ).toBeVisible();

    await page.getByRole("link", { name: "Back to my students" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "My students" })).toBeVisible();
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
