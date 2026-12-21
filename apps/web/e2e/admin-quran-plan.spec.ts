import { test, expect, type Page } from "@playwright/test";

// The Quran plan of each level, with a mocked API: the admin sets the beginner level to part of
// Al-Fatiha, then gives the intermediate level all the app's ayat again.

const ADMIN = { token: "e2e-admin-token", user: { id: "e2e-admin-0001", role: "platform_admin" } };

const AYAT = [
  ...Array.from({ length: 7 }, (_, i) => ({
    surah: 1,
    ayah: i + 1,
    en: "Al-Fatiha",
    ar: "الفاتحة",
  })),
  ...Array.from({ length: 4 }, (_, i) => ({
    surah: 112,
    ayah: i + 1,
    en: "Al-Ikhlas",
    ar: "الإخلاص",
  })),
].map(({ surah, ayah, en, ar }) => ({ surah, ayah, surahNameEn: en, surahNameAr: ar, text: "نص" }));

type Plan = {
  level: string;
  surah: number | null;
  fromAyah: number | null;
  toAyah: number | null;
  ayatPerLesson: number;
};

/** The plans API in memory; it keeps what the page sent. */
async function mockPlans(page: Page) {
  const plans: Plan[] = [
    { level: "beginner", surah: null, fromAyah: null, toAyah: null, ayatPerLesson: 5 },
    { level: "intermediate", surah: 112, fromAyah: 1, toAyah: 2, ayatPerLesson: 2 },
    { level: "advanced", surah: null, fromAyah: null, toAyah: null, ayatPerLesson: 5 },
  ];
  const sent: { method: string; level?: string; body?: unknown }[] = [];
  await page.route("**/api/v1/quran/ayat", (route) =>
    route.fulfill({ json: { status: "success", ayat: AYAT } }),
  );
  await page.route("**/api/v1/content/quran-plans**", async (route) => {
    const request = route.request();
    const level = /quran-plans\/([a-z]+)$/.exec(new URL(request.url()).pathname)?.[1];
    if (request.method() === "GET") {
      return route.fulfill({ json: { status: "success", plans } });
    }
    const body = request.postDataJSON() as Omit<Plan, "level"> | null;
    sent.push({ method: request.method(), level, body });
    const plan = plans.find((item) => item.level === level)!;
    Object.assign(
      plan,
      request.method() === "PUT"
        ? body
        : { surah: null, fromAyah: null, toAyah: null, ayatPerLesson: 5 },
    );
    return route.fulfill({ json: { status: "success", plan } });
  });
  return sent;
}

async function openQuranPlan(page: Page) {
  await page.route("**/api/v1/auth/login", (route) =>
    route.fulfill({ status: 200, json: { status: "success", ...ADMIN } }),
  );
  await page.route("**/api/v1/admin/shell", (route) =>
    route.fulfill({ json: { status: "success", unread: 0, openReports: 0 } }),
  );
  await page.route("**/api/v1/admin/dashboard?**", (route) =>
    route.fulfill({ status: 503, json: { status: "error" } }),
  );
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-admin");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  // Not in the sidebar: from the dashboard's shortcuts
  await expect(page.locator("main").getByRole("link", { name: "Reassign reviewer" })).toBeVisible();
  await page.locator("main").getByRole("link", { name: "Quran plan" }).click();
  await expect(page).toHaveURL(/\/en\/admin\/quran-plan/);
  await expect(page.getByRole("heading", { level: 1, name: "Quran plan" })).toBeVisible();
}

test("sets a level's plan to part of a surah, and clears another", async ({ page }) => {
  const sent = await mockPlans(page);
  await openQuranPlan(page);

  const beginner = page.getByRole("region", { name: "Beginner" });
  await expect(beginner.getByText("No plan: all the app's ayat, 5 ayat a lesson")).toBeVisible();
  await beginner.getByLabel("Surah").selectOption({ label: "Al-Fatiha" });
  await beginner.getByLabel("From ayah").selectOption("2");
  await beginner.getByLabel("To ayah").selectOption("4");
  await beginner.getByLabel("Ayat in a lesson").selectOption("2");
  await beginner.getByRole("button", { name: "Save plan" }).click();
  await expect(beginner.getByText(/The plan is saved/)).toBeVisible();
  await expect(beginner.getByText("Al-Fatiha, ayat 2 to 4, 2 ayat a lesson")).toBeVisible();

  const intermediate = page.getByRole("region", { name: "Intermediate" });
  await expect(intermediate.getByText("Al-Ikhlas, ayat 1 to 2, 2 ayat a lesson")).toBeVisible();
  await intermediate.getByRole("button", { name: "Use all ayat" }).click();
  await expect(
    intermediate.getByText("No plan: all the app's ayat, 5 ayat a lesson"),
  ).toBeVisible();

  expect(sent).toEqual([
    {
      method: "PUT",
      level: "beginner",
      body: { surah: 1, fromAyah: 2, toAyah: 4, ayatPerLesson: 2 },
    },
    { method: "DELETE", level: "intermediate", body: null },
  ]);
});
