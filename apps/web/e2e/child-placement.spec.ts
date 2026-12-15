import { test, expect, type Page } from "@playwright/test";

// A subject's placement test comes the first time the child starts that subject, not before the
// child's day (Mohammad, 11/12). Synthetic data: the API answers are mocked, and the ayah's text
// is a placeholder, not Quranic text. Calls the test does not answer get a 404.

const LAYLA = "c00000000000000000000001";

/** Layla's family, with a Quran mission today and the placement test state given. */
async function mockFamily(page: Page, quranPlaced: boolean, levelConfirmed = false) {
  const calls = { placementStarted: 0, sessionStarted: 0 };
  let placed = quranPlaced;
  const session = {
    id: "s0000000000000000000001",
    surah: 112,
    ayatInSurah: 4,
    status: "active",
    currentAyah: 1,
    secondsLeft: 600,
    forTeacher: [],
    tries: [],
  };
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const ok = (body: object) => route.fulfill({ json: { status: "success", ...body } });
    const base = `/api/v1/children/${LAYLA}`;

    if (path === "/api/v1/auth/login") {
      return ok({
        token: "e2e-parent-token",
        user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
        family: { id: "f00000000000000000000001" },
      });
    }
    const layla = {
      id: LAYLA,
      name: "Layla",
      gender: "female",
      dateOfBirth: "2019-05-01T00:00:00.000Z",
      ageBand: "6-8",
      status: "active",
      hasPin: true,
    };
    if (path === "/api/v1/children") return ok({ children: [layla] });
    // The Quran planet reads the child on its own (a QR child cannot read the family's list).
    if (path === base) return ok({ child: layla });
    if (path === `/api/v1/consents/${LAYLA}`) {
      return ok({ consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }] });
    }
    if (path === `${base}/pin/verify`) return ok({ ok: true });
    if (path === "/api/v1/quran/ayat") {
      return ok({
        ayat: [1, 2, 3, 4].map((ayah) => ({
          surah: 112,
          ayah,
          surahNameAr: "سورة تجريبية",
          surahNameEn: "Test surah",
          text: "نص تجريبي",
        })),
      });
    }
    if (path === `${base}/today`) {
      return ok({
        plan: {
          date: "2026-12-11",
          timeZone: "Asia/Amman",
          items: [
            { kind: "ayah", reasonRule: "continue_quran", surah: 112, ayah: 1, text: "نص تجريبي" },
          ],
        },
      });
    }
    if (path === `${base}/placement` && request.method() === "GET") {
      return ok({
        tracks: [
          placed
            ? { track: "quran", status: "completed", id: "p1", score: 50, level: 2 }
            : { track: "quran", status: "not_started" },
          { track: "arabic", status: "not_started" },
        ],
      });
    }
    if (path === `${base}/placement` && request.method() === "POST") {
      calls.placementStarted += 1;
      if (levelConfirmed) {
        const message = "Quran level changes require teacher confirmation";
        return route.fulfill({ status: 409, json: { message } });
      }
      const prompt = { en: "Pick a word", ar: "اختر كلمة" };
      return ok({
        placement: {
          id: "p1",
          track: "quran",
          questions: [
            {
              code: "q1",
              prompt,
              choices: [
                { id: "a", en: "Sun", ar: "شمس" },
                { id: "b", en: "Moon", ar: "قمر" },
              ],
            },
          ],
        },
      });
    }
    if (path === `${base}/placement/p1/answers`) {
      placed = true;
      return ok({ placement: { track: "quran", score: 100, level: 2, right: 1, total: 1 } });
    }
    if (path === `${base}/quran-sessions` && request.method() === "POST") {
      calls.sessionStarted += 1;
      return ok({ session });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  // Layla's pet is the cat on this device, so her day opens on the Space home.
  await page.addInitScript((child) => {
    localStorage.setItem("tibyan.pets.v1", JSON.stringify({ [child]: "cat" }));
  }, LAYLA);
  return calls;
}

/** Signs the synthetic parent in, opens Layla's world with her PIN, then her missions. */
async function openMissions(page: Page) {
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: "Start session" }).click();
  // The dashboard's "Enter child interface" opens Layla's PIN screen.
  await page.getByRole("link", { name: "Enter child interface" }).first().click();
  for (const key of ["1", "2", "3", "4"]) {
    await page.getByRole("button", { name: key, exact: true }).click();
  }
  // The day opens at once: no placement test before it.
  await expect(page).toHaveURL(/\/en\/today$/, { timeout: 20000 });
  await page.getByRole("button", { name: /Tasks/ }).click();
}

test.describe("Placement test per subject", () => {
  test("the first Quran mission starts with the Quran test, then the session", async ({ page }) => {
    const calls = await mockFamily(page, false);
    await openMissions(page);
    expect(calls.placementStarted).toBe(0);

    await page.getByRole("button", { name: "Start: Quran task" }).click();
    await expect(page).toHaveURL(/\/en\/placement$/);
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await page.getByText("Sun", { exact: true }).click();
    await page.getByRole("button", { name: "Check answer" }).click();
    await page.getByRole("link", { name: "Let’s go to my world" }).click();

    // Only the Quran test: the Arabic one waits for the Arabic planet.
    await expect(page).toHaveURL(/\/en\/quran$/);
    await expect(page.getByRole("button", { name: "I understand" })).toBeVisible();
    expect(calls.placementStarted).toBe(1);
    expect(calls.sessionStarted).toBe(1);
  });

  test("a placed child goes straight to the Quran session", async ({ page }) => {
    const calls = await mockFamily(page, true);
    await openMissions(page);
    await page.getByRole("button", { name: "Start: Quran task" }).click();
    await expect(page).toHaveURL(/\/en\/quran$/);
    await expect(page.getByRole("button", { name: "I understand" })).toBeVisible();
    expect(calls.placementStarted).toBe(0);
  });

  test("a Quran level the teacher confirmed needs no test", async ({ page }) => {
    const calls = await mockFamily(page, false, true);
    await openMissions(page);
    await page.getByRole("button", { name: "Start: Quran task" }).click();
    await expect(page).toHaveURL(/\/en\/quran$/);
    await expect(page.getByRole("button", { name: "I understand" })).toBeVisible();
    expect(calls.placementStarted).toBe(1);
  });

  test("the placement page without a chosen subject opens the day", async ({ page }) => {
    await mockFamily(page, false);
    await openMissions(page);
    await page.evaluate(() => {
      history.pushState({}, "", "/en/placement");
      dispatchEvent(new PopStateEvent("popstate"));
    });
    await expect(page).toHaveURL(/\/en\/today$/);
  });
});
