import { expect, test, type Page } from "@playwright/test";

// The Platform Admin's Reports page with a mocked API. The rules are tested in
// apps/api/tests/api/admin-reports.test.js.
const id = "a".repeat(24);
const sami = { id: "b".repeat(24), name: "Sami T." };
const row = {
  id,
  reference: "R-0220",
  reporterRole: "parent",
  subject: "The app closes",
  type: "technical",
  problem: null,
  status: "new",
  createdAt: new Date().toISOString(),
  assignedTo: null as typeof sami | null,
};
const numbers = { new: 4, inProgress: 10, resolved: 31, medianMs: 129600000 };
const list = {
  items: [row],
  total: 14,
  page: 1,
  pages: 3,
  metrics: { current: numbers, before: { ...numbers, new: 2 } as typeof numbers | null },
};
let report: typeof row & Record<string, unknown>;
let counts = 4;

async function openReports(page: Page, locale = "en") {
  report = {
    ...row,
    version: 0,
    description: "It closes after the first lesson.",
    reporterName: "Huda Khalil",
    note: null,
    activity: [{ kind: "received", at: row.createdAt }],
  };
  counts = 4;
  await page.route("**/api/v1/auth/login", (r) =>
    r.fulfill({
      json: { status: "success", token: "t", user: { id: "admin", role: "platform_admin" } },
    }),
  );
  await page.route("**/api/v1/admin/shell", (r) =>
    r.fulfill({ json: { openReports: 14, newReports: counts, unread: 0, openFlags: 0 } }),
  );
  await page.route("**/api/v1/admin/dashboard?**", (r) => r.fulfill({ status: 503, json: {} }));
  await page.route("**/api/v1/health", (r) => r.fulfill({ json: { status: "ok" } }));
  await page.route("**/api/v1/admin/reports/" + id, (r) =>
    r.fulfill({ json: { report, owners: [sami] } }),
  );
  await page.goto(`/${locale}/dev/session`);
  await page.getByRole("textbox").fill("admin");
  await page.locator("form button").first().click();
  await page.locator('aside:visible a[href$="/admin/reports"]').click();
}

test("lists, filters, empties and retries", async ({ page }) => {
  let answer: object | null = list;
  await page.route("**/api/v1/admin/reports?**", (r) =>
    answer ? r.fulfill({ json: answer }) : r.fulfill({ status: 503, json: {} }),
  );
  await openReports(page);
  const main = page.locator("main");
  await expect(page.locator("aside:visible").getByRole("link", { name: /Reports/ })).toContainText(
    "4",
  );
  await expect(page.locator("aside:visible nav li")).toHaveCount(9);
  await expect(main.getByText("1.5 days")).toBeVisible();
  await expect(main.getByText("Up 100% this week")).toBeVisible();
  await expect(main.getByText("No change this week")).toHaveCount(3);
  await expect(main.getByText("Showing 1–6 of 14")).toBeVisible();
  const request = page.waitForRequest(
    (r) => r.url().includes("status=resolved") && r.url().includes("days=30"),
  );
  await main.getByRole("combobox", { name: "Status" }).selectOption("resolved");
  await request;
  answer = null;
  await main.getByRole("searchbox").fill("sound");
  await expect(main.getByText("Couldn’t load reports.")).toBeVisible();
  answer = {
    items: [],
    total: 0,
    page: 1,
    pages: 0,
    metrics: { current: { new: 0, inProgress: 0, resolved: 0, medianMs: null }, before: null },
  };
  await main.getByRole("button", { name: "Try again" }).click();
  await expect(main.getByText("No reports match these filters")).toBeVisible();
  await main.getByRole("button", { name: "Clear filters" }).click();
  await expect(main.getByText("No reports right now")).toBeVisible();
  await expect(main.getByText("Nothing to compare yet")).toHaveCount(4);
  expect(page.url()).not.toContain("sound");
});

test("assigns, needs a note to resolve and says who was told", async ({ page }) => {
  await page.route("**/api/v1/admin/reports?**", (r) => r.fulfill({ json: list }));
  await page.route("**/api/v1/admin/reports/*/assign", (r) => {
    expect(r.request().postDataJSON()).toEqual({ version: 0, owner: sami.id });
    report = { ...report, status: "in_progress", version: 1, assignedTo: sami };
    counts = 3;
    return r.fulfill({ json: { report: { id, status: "in_progress", version: 1 } } });
  });
  let stale = true;
  await page.route("**/api/v1/admin/reports/*/resolve", (r) => {
    expect(r.request().postDataJSON()).toEqual({ version: 1, note: "Fixed in 2.1" });
    if (stale) {
      stale = false;
      return r.fulfill({ status: 409, json: { error: "stale" } });
    }
    return r.fulfill({ json: { report: { status: "resolved" }, notified: true } });
  });
  await openReports(page);
  const main = page.locator("main");
  await main.getByRole("button", { name: "Open report R-0220" }).click();
  await expect(main.getByText("It closes after the first lesson.")).toBeVisible();
  expect(page.url()).not.toContain(id);
  const resolve = main.getByRole("button", { name: "Resolve with note" });
  await expect(resolve).toBeDisabled();
  await main.getByRole("combobox").selectOption(sami.id);
  await main.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(main.getByText("Report assigned")).toBeVisible();
  await expect(main.getByText("In progress")).toBeVisible();
  await expect(page.locator("aside:visible").getByRole("link", { name: /Reports/ })).toContainText(
    "3",
  );
  await main.getByRole("textbox").fill("   ");
  await expect(resolve).toBeDisabled();
  await main.getByRole("textbox").fill(" Fixed in 2.1 ");
  await resolve.click();
  await expect(main.getByText(/changed on another page/)).toBeVisible();
  // The note is not lost
  await resolve.click();
  await expect(main.getByText("R-0220 resolved")).toBeVisible();
  await expect(main.getByText(/The reporter was notified/)).toBeVisible();
});

test("asks before dismissing and does not claim a notice nobody got", async ({ page }) => {
  await page.route("**/api/v1/admin/reports?**", (r) => r.fulfill({ json: list }));
  let sent = 0;
  await page.route("**/api/v1/admin/reports/*/dismiss", (r) => {
    sent += 1;
    return r.fulfill({ json: { report: { status: "dismissed" }, notified: false } });
  });
  await openReports(page);
  const main = page.locator("main");
  await main.getByRole("button", { name: "Open report R-0220" }).click();
  await main.getByRole("button", { name: "Dismiss" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Cancel" }).last().click();
  expect(sent).toBe(0);
  await main.getByRole("button", { name: "Dismiss" }).click();
  await dialog.getByRole("button", { name: "Dismiss", exact: true }).click();
  await expect(main.getByText("R-0220 dismissed")).toBeVisible();
  await expect(main.getByText(/wasn’t notified/)).toBeVisible();
  expect(sent).toBe(1);
});

test("fits a tablet in Arabic and the dark theme", async ({ page }) => {
  await page.route("**/api/v1/admin/reports?**", (r) => r.fulfill({ json: list }));
  await openReports(page, "ar");
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.getByRole("button", { name: "الوضع الداكن" }).first().click();
  const main = page.locator("main");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(main.getByRole("heading", { name: "البلاغات", exact: true })).toBeVisible();
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(await fits()).toBe(true);
  await main.getByRole("button", { name: /R-0220/ }).click();
  await expect(main.getByText("It closes after the first lesson.")).toBeVisible();
  expect(await fits()).toBe(true);
});
