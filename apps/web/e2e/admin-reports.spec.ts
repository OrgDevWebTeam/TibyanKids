import { expect, test, type Page } from "./test";
import { openSignedIn } from "./admin-session";

// The Platform Admin's Reports page with a mocked API. The rules are tested in
// apps/api/tests/features/admin/admin-reports.test.js.
const id = "a".repeat(24);
const sami = { id: "b".repeat(24), name: "Sami T." };
const row = {
  id,
  reference: "R-0220",
  reporter: { id: "c".repeat(24), name: "Huda Khalil" } as { id: string; name: string } | null,
  reporterRole: "parent",
  subject: "The app closes",
  type: "technical",
  manageable: true,
  problem: null,
  status: "new",
  createdAt: new Date().toISOString(),
  assignedTo: null as typeof sami | null,
};
const numbers = { total: 52, new: 4, inProgress: 10, resolved: 31, medianMs: 129600000 };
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
    note: null,
    activity: [{ kind: "received", at: row.createdAt }],
  };
  counts = 4;
  await page.route("**/api/v1/admin/shell", (r) =>
    r.fulfill({ json: { openReports: 14, newReports: counts, unread: 0, openFlags: 0 } }),
  );
  await page.route("**/api/v1/admin/dashboard?**", (r) => r.fulfill({ status: 503, json: {} }));
  await page.route("**/api/v1/health", (r) => r.fulfill({ json: { status: "ok" } }));
  await page.route("**/api/v1/admin/reports/" + id, (r) =>
    r.fulfill({ json: { report, owners: [sami] } }),
  );
  await openSignedIn(page, `/${locale}/admin/reports`, "admin", "platform_admin");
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
  await expect(page.locator("aside:visible nav li")).toHaveCount(10);
  await expect(main.getByText("1.5 days")).toBeVisible();
  await expect(main.getByText("Up 100% this week")).toBeVisible();
  await expect(main.getByText("No change this week")).toHaveCount(4);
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
    metrics: {
      current: { total: 0, new: 0, inProgress: 0, resolved: 0, medianMs: null },
      before: null,
    },
  };
  await main.getByRole("button", { name: "Try again" }).click();
  await expect(main.getByText("No reports match these filters")).toBeVisible();
  await main.getByRole("button", { name: "Clear filters" }).click();
  await expect(main.getByText("No reports right now")).toBeVisible();
  await expect(main.getByText("Nothing to compare yet")).toHaveCount(5);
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
  await main.getByRole("button", { name: "Details R-0220" }).click();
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

test("names the account that reported, and the parent when it came through the child", async ({
  page,
}) => {
  const items = [
    row,
    { ...row, id: "d".repeat(24), reference: "R-0221", reporterRole: "child" },
    { ...row, id: "e".repeat(24), reference: "R-0222", reporter: null },
  ];
  await page.route("**/api/v1/admin/reports?**", (r) => r.fulfill({ json: { ...list, items } }));
  await openReports(page);
  const rows = page.locator("main tbody tr");
  await expect(rows.nth(0)).toContainText("Huda Khalil" + "c".repeat(24) + "Parent");
  await expect(rows.nth(0)).not.toContainText("child");
  await expect(rows.nth(1)).toContainText("Parent · through the child’s account");
  await expect(rows.nth(1)).toContainText("Huda Khalil");
  await expect(rows.nth(2)).toContainText("Deleted account");
  await expect(rows.nth(0).getByRole("button")).toHaveText("Details");
  report = { ...report, reporterRole: "child" };
  await rows.nth(0).getByRole("button").click();
  await expect(page.getByRole("heading", { name: "Reporter" })).toBeVisible();
  await expect(page.getByText("c".repeat(24))).toBeVisible();
  await expect(page.getByText("Parent · through the child’s account")).toBeVisible();
});

test("a report about content is only read here", async ({ page }) => {
  const content = { ...row, type: "content", manageable: false, reference: null };
  await page.route("**/api/v1/admin/reports?**", (r) =>
    r.fulfill({ json: { ...list, items: [content] } }),
  );
  await openReports(page);
  report = { ...report, ...content, description: null, reason: "incorrect" };
  const main = page.locator("main");
  await expect(main.getByRole("cell", { name: "Content problem" })).toBeVisible();
  await expect(main.getByRole("cell", { name: "Review Admin" })).toBeVisible();
  await main.getByRole("button", { name: "Details The app closes" }).click();
  await expect(main.getByText("Incorrect information")).toBeVisible();
  await expect(main.getByText(/You can follow this one here/)).toBeVisible();
  await expect(main.getByRole("button")).toHaveCount(0);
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
  await main.getByRole("button", { name: "Details R-0220" }).click();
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
