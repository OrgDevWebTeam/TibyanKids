import { test, expect, type Page } from "@playwright/test";

// Sessions · Who reviews recordings (docs/contracts/teacher-reviews.md): for the Quran, the child's
// first teacher until the parent chooses another of the child's teachers. The API has an Arabic
// reviewer too, which the page leaves out. Synthetic data: the API is mocked.

const LAYLA = "c00000000000000000000001";
const OMAR = "c00000000000000000000002";
const MARIAM = { id: "t1", name: "Mariam Test" };
const NOOR = { id: "t2", name: "Noor Test" };

async function openSessions(page: Page, locale: "en" | "ar" = "en") {
  const chosen: unknown[] = [];
  const kid = (id: string, name: string) => ({
    id,
    name,
    gender: "female",
    dateOfBirth: "2019-05-01T00:00:00.000Z",
    ageBand: "6-8",
    status: "active",
    hasPin: true,
  });
  const nobody = { reviewTeacherId: null, teachers: [] };
  const reviewer = { quran: MARIAM.id, arabic: MARIAM.id };
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const { pathname: path } = new URL(request.url());
    const ok = (body: object = {}) => route.fulfill({ json: { status: "success", ...body } });
    if (path === "/api/v1/auth/login") {
      return ok({
        token: "e2e-parent-token",
        user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
        family: { id: "f00000000000000000000001" },
      });
    }
    if (path === "/api/v1/children")
      return ok({ children: [kid(LAYLA, "Layla"), kid(OMAR, "Omar")] });
    if (path.startsWith("/api/v1/consents/"))
      return ok({ consents: [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }] });
    if (path === `/api/v1/children/${OMAR}/review-teacher`)
      return ok({ subjects: { quran: nobody, arabic: nobody } });
    if (path === `/api/v1/children/${LAYLA}/review-teacher`) {
      if (request.method() === "PUT") {
        const body = request.postDataJSON() as {
          subject: "quran" | "arabic";
          teacherId: string;
        };
        chosen.push(body);
        if (chosen.length === 1) return route.fulfill({ status: 500, json: { message: "No" } });
        reviewer[body.subject] = body.teacherId;
      }
      const teachers = [MARIAM, NOOR];
      return ok({
        subjects: {
          quran: { reviewTeacherId: reviewer.quran, teachers },
          arabic: { reviewTeacherId: reviewer.arabic, teachers },
        },
      });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("e2e-parent");
  await page
    .getByRole("button", { name: locale === "en" ? "Start session" : "ابدأ الجلسة" })
    .click();
  await page.waitForURL(/\/(en|ar)\/dashboard\?child=/);
  await page.evaluate((path) => {
    history.pushState({}, "", path);
    dispatchEvent(new PopStateEvent("popstate"));
  }, `/${locale}/dashboard/sessions`);
  return chosen;
}

test("the parent changes the teacher who reviews, and sees who reviews without one", async ({
  page,
}) => {
  const chosen = await openSessions(page);
  const card = page.getByRole("region", { name: "Who reviews recordings" });
  const select = card.getByRole("combobox", { name: /Layla.*Quran reviewer/ });
  await expect(select).toHaveValue(MARIAM.id);
  await expect(card.getByRole("combobox")).toHaveCount(1);
  await expect(card).not.toContainText("Arabic");
  await expect(card).toContainText(/Omar.* has no Quran teacher yet/);

  await select.selectOption({ label: NOOR.name });
  await expect(card).toContainText("We couldn’t save this.");
  await expect(select).toHaveValue(MARIAM.id);
  await select.selectOption({ label: NOOR.name });
  await expect(card.getByText("Saved.")).toBeVisible();
  await expect(select).toHaveValue(NOOR.id);
  const choice = { subject: "quran", teacherId: NOOR.id };
  expect(chosen).toEqual([choice, choice]);
  await card.screenshot({ path: test.info().outputPath("card.png") });
});

test("is in Arabic too", async ({ page }) => {
  await openSessions(page, "ar");
  const card = page.getByRole("region", { name: "من يراجع التسجيلات" });
  await expect(card.getByRole("combobox")).toHaveCount(1);
  await card.screenshot({ path: test.info().outputPath("card-ar.png") });
});
