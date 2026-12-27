import { expect, test, type Page } from "./test";

// The teacher's Report page with a mocked API: calls the test does not answer get a 404. That it
// reaches the Platform Admin only is tested in apps/api/tests/features/admin/admin-reports.test.js.

async function openReport(page: Page, { fails = 0, locale = "en" } = {}) {
  const sent: unknown[] = [];
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/v1/auth/login")
      return route.fulfill({
        json: {
          status: "success",
          token: "e2e-teacher-token",
          user: { id: "64b000000000000000000001", role: "teacher", name: "Mariam Saleh" },
        },
      });
    if (path === "/api/v1/teacher/reports") {
      sent.push(route.request().postDataJSON());
      if (sent.length <= fails) return route.abort();
      return route.fulfill({
        status: 201,
        json: { report: { id: "a1", reference: "R-0042", status: "open" } },
      });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-teacher");
  await page.getByRole("button", { name: "Start session" }).click();
  await page.waitForURL(/\/en\/teacher\//);
  if (locale === "ar") await page.goto("/ar/teacher/report");
  else
    await page
      .getByRole("navigation", { name: "Teacher pages" })
      .first()
      .getByRole("link", { name: "Report", exact: true })
      .click();
  await page.waitForURL(/\/teacher\/report$/);
  return sent;
}

test("a teacher reports harassment, and nothing typed is lost when sending fails", async ({
  page,
}) => {
  const sent = await openReport(page, { fails: 1 });
  const main = page.getByRole("main");
  const type = main.getByRole("combobox", { name: "Problem type" });
  await expect(main.getByText(/Only the platform administrators read your report/)).toBeVisible();

  await main.getByRole("button", { name: "Send report" }).click();
  await expect(main.getByText("Some details are missing")).toBeVisible();
  await expect(type).toBeFocused();
  expect(sent).toEqual([]);

  await type.click();
  await expect(main.getByRole("option")).toHaveText([
    "Harassment or abuse",
    "Rude or disrespectful parent",
    "Child safety concern",
    "Session or booking problem",
    "Technical problem",
    "Other",
  ]);
  await main.getByRole("option", { name: "Rude or disrespectful parent" }).click();
  await expect(main.getByText("Is someone in danger right now?")).toBeHidden();
  await type.click();
  await main.getByRole("option", { name: "Harassment or abuse" }).click();
  await expect(main.getByText("Is someone in danger right now?")).toBeVisible();

  const long = "Insults after the lesson. ".repeat(40).trim();
  await main.getByLabel("Subject").fill("Messages from a parent");
  await main.getByLabel("Description").fill(long);
  await main.getByRole("button", { name: "Send report" }).click();
  await expect(main.getByText("Your report wasn’t sent")).toBeVisible();
  await main.getByRole("button", { name: "Try again" }).click();

  await expect(main.getByRole("heading", { name: "Thank you for your report" })).toBeFocused();
  await expect(main.getByText("R-0042")).toBeVisible();
  await expect(main.getByText(/a platform administrator will look into it/)).toBeVisible();
  const report = { type: "harassment", subject: "Messages from a parent", description: long };
  expect(sent).toEqual([report, report]);
  await main.getByRole("link", { name: "Done" }).click();
  await page.waitForURL(/\/en\/teacher\/dashboard$/);
});

test("fits a phone in Arabic", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openReport(page, { locale: "ar" });
  const main = page.getByRole("main");
  await main.getByRole("combobox", { name: "نوع المشكلة" }).click();
  await main.getByRole("option", { name: "تحرّش أو إساءة" }).click();
  await expect(main.getByText("هل هناك شخص في خطر الآن؟")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
