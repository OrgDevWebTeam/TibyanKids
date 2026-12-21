import { test, expect, type Page } from "@playwright/test";

// Report (Figma "Parent Dashboard", section 9) with synthetic data: the API answers are mocked.
// Unanswered calls get a 404.

const PARENT = {
  token: "e2e-parent-token",
  user: { id: "e2e-parent-0001", role: "parent", name: "Amina" },
  family: { id: "f00000000000000000000001" },
};
const LAYLA = "c00000000000000000000001";

/** The parent's API. The first report fails when `failFirst`; `hold` keeps each one waiting. */
async function mockParent(page: Page, { failFirst = false, hold = Promise.resolve() } = {}) {
  const reports: unknown[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/v1/auth/login")
      return route.fulfill({ json: { status: "success", ...PARENT } });
    if (path === "/api/v1/children") {
      const child = {
        id: LAYLA,
        name: "Layla",
        dateOfBirth: "2019-05-01T00:00:00.000Z",
        ageBand: "6-8",
        status: "active",
        hasPin: true,
      };
      return route.fulfill({ json: { status: "success", children: [child] } });
    }
    if (path === `/api/v1/consents/${LAYLA}`) {
      const consents = [{ status: "granted", createdAt: "2026-11-01T09:00:00.000Z" }];
      return route.fulfill({ json: { status: "success", consents } });
    }
    if (path === "/api/v1/reports") {
      reports.push(route.request().postDataJSON());
      await hold;
      if (failFirst && reports.length === 1) return route.abort();
      const report = { id: "a1", reference: "R-0001", status: "open" };
      return route.fulfill({ status: 201, json: { status: "success", report } });
    }
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  return reports;
}

async function openReport(page: Page) {
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("e2e-parent");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/en\/dashboard\?child=/, { timeout: 20000 });
  await page.getByRole("link", { name: "Report", exact: true }).first().click();
  await expect(page).toHaveURL(/\/en\/dashboard\/report/, { timeout: 20000 });
}

test("asks for the empty fields, then sends the report and shows its reference", async ({
  page,
}) => {
  let release = () => {};
  const hold = new Promise<void>((resolve) => (release = resolve));
  const reports = await mockParent(page, { hold });
  await openReport(page);
  const main = page.getByRole("main");
  const type = main.getByRole("combobox", { name: "Problem type" });

  await main.getByRole("button", { name: "Send report" }).click();
  await expect(main.getByRole("alert")).toContainText("Some details are missing");
  await expect(main.getByText("Add a subject.")).toBeVisible();
  await expect(main.getByText("Describe the problem.")).toBeVisible();
  await expect(type).toBeFocused();

  // The keyboard works the list; Other asks what the problem is.
  await page.keyboard.press("Enter");
  await expect(main.getByRole("option")).toHaveText(["Technical issue", "Content issue", "Other"]);
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await expect(type).toHaveText("Other");
  await expect(main.getByRole("listbox")).toBeHidden();
  await main.getByLabel("Tell us what the problem is").fill("Colours");
  await main.getByLabel("Subject").fill(" Hard to read ");
  await main.getByLabel("Description").fill("The text is too light.");
  await expect(main.getByRole("alert")).toBeHidden();

  await main.getByRole("button", { name: "Send report" }).click();
  await expect(main.getByRole("button", { name: "Loading…" })).toBeDisabled();
  await expect(main.getByLabel("Subject")).toBeDisabled();
  release();
  const title = main.getByRole("heading", { name: "Thank you for your report" });
  await expect(title).toBeFocused();
  await expect(main.getByText(/get back to you as soon as possible/)).toBeVisible();
  await expect(main.getByText("R-0001")).toBeVisible();
  expect(reports).toEqual([
    {
      type: "other",
      problem: "Colours",
      subject: "Hard to read",
      description: "The text is too light.",
    },
  ]);

  await main.getByRole("link", { name: "Done" }).click();
  await expect(page).toHaveURL(/\/en\/dashboard\?child=/);
});

test("keeps what was typed when sending fails, and sends it again", async ({ page }) => {
  const reports = await mockParent(page, { failFirst: true });
  await openReport(page);
  const main = page.getByRole("main");
  await main.getByRole("combobox", { name: "Problem type" }).click();
  await main.getByRole("option", { name: "Technical issue" }).click();
  await main.getByLabel("Subject").fill("No sound");
  await main.getByLabel("Description").fill("The story has no sound.");
  await main.getByRole("button", { name: "Send report" }).click();

  await expect(main.getByRole("alert")).toContainText("Your report wasn’t sent");
  await expect(main.getByLabel("Subject")).toHaveValue("No sound");
  const retry = main.getByRole("button", { name: "Try again" });
  await expect(retry).toBeFocused();
  await retry.click();
  await expect(main.getByText("R-0001")).toBeVisible();
  expect(reports).toHaveLength(2);
  expect(reports[1]).toEqual(reports[0]);
});
