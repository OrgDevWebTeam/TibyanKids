import { test, expect } from "@playwright/test";

const roles = ["child", "parent", "teacher", "content_admin", "reviewer", "platform_admin"];
const activeUsers = (counts: number[]) => ({
  total: counts.reduce((a, b) => a + b, 0),
  roles: roles.map((role, i) => ({ role, total: counts[i] })),
});
const empty = {
  status: "success",
  activeUsers: activeUsers([0, 0, 0, 0, 0, 0]),
  timeZone: "UTC",
  asOf: "2026-12-17T09:00:00Z",
  needAttention: { total: 0, pending: 0, suspended: 0, now: 0 },
  supportFlags: 0,
  supportFlagsNow: 0,
  reports: { open: 0, now: 0, new: 0, newBefore: 0 },
  highRisk: { new: 0, newBefore: 0, recent: [] },
  recentAudit: [],
};
test.beforeEach(async ({ page }) => {
  await page.route("**/api/v1/auth/login", (route) =>
    route.fulfill({
      json: {
        status: "success",
        token: "test-admin",
        user: { id: "test", role: "platform_admin" },
      },
    }),
  );
  await page.route("**/api/v1/admin/shell", (route) =>
    route.fulfill({ json: { status: "success", openReports: 0, unread: 0 } }),
  );
  await page.route("**/api/v1/health", (route) => route.fulfill({ json: { status: "ok" } }));
  await page.goto("/en/dev/session");
  await page.getByRole("textbox").fill("test-admin");
});

test("overview handles loading, failure, retry, zero counts and period changes", async ({
  page,
}) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let offline = true;
  await page.route("**/api/v1/admin/dashboard?**", async (route) => {
    if (offline) {
      await gate;
      await route.fulfill({ status: 503, json: { status: "error" } });
      return;
    }
    const days = new URL(route.request().url()).searchParams.get("days");
    await route.fulfill({
      json:
        days === "7"
          ? empty
          : {
              ...empty,
              reports: { open: 3, now: 5, new: 4, newBefore: 2 },
              highRisk: {
                new: days === "1" ? 2 : 9,
                newBefore: days === "1" ? 1 : 6,
                recent: [],
              },
              activeUsers: activeUsers([30, 1200, 14, 2, 1, 3]),
            },
    });
  });
  await page.getByRole("button", { name: "Start session" }).click();
  const main = page.locator("main");
  await expect(main.locator("div[aria-busy=true]")).toBeVisible();
  release();
  await expect(main.getByText("Couldn’t load dashboard data")).toBeVisible();
  offline = false;
  await main.getByRole("button", { name: "Try again" }).click();
  await expect(main.getByText("No events in this period")).toHaveCount(2);
  await expect(main.getByText(/7 days · Total 0$/)).toBeVisible();
  await expect(main.getByLabel("Period")).toHaveValue("7");
  await main.getByLabel("Period").selectOption("30");
  await expect(
    main.getByText("New reports 4 · +100% vs previous period · Total now 5"),
  ).toBeVisible();
  const risk = main.locator("section").filter({ hasText: /^High-risk actions/ });
  await expect(risk).toContainText("9+50% vs previous period");
  await expect(main.getByRole("link", { name: "View all" })).toHaveAttribute(
    "href",
    "/en/admin/audit?range=30",
  );
  await expect(main.getByRole("link", { name: "Audit log", exact: true })).toHaveAttribute(
    "href",
    "/en/admin/audit?range=30&risk=high",
  );
  await main.getByLabel("Period").selectOption({ label: "Last 24 hours" });
  await expect(risk).toContainText("2+100% vs previous period");
  await main.getByLabel("Period").selectOption("30");
  // The people who used the platform in the chosen period
  const active = main.locator("section").filter({ hasText: "Active users by role" });
  await expect(active.getByText(/Total 1,250$/)).toBeVisible();
  await expect(active).toContainText("Children30Parents1,200Teachers14");
  await expect(main.getByText("Teacher Assignments")).toHaveCount(0);
  await expect(main.getByText("Reward Rules")).toHaveCount(0);
  await expect(main.getByText("Quran plan")).toHaveCount(0);
  await expect(main.getByText("Reassign reviewer")).toHaveCount(0);
  for (const [name, path] of [
    ["Customers", "customers"],
    ["Staff", "staff"],
  ] as const) {
    await expect(main.getByRole("link", { name })).toHaveAttribute(
      "href",
      "/en/admin/users/" + path,
    );
  }
  await expect(main.getByRole("link", { name: "View all" })).toHaveAttribute(
    "href",
    "/en/admin/audit?range=30",
  );
  await page.route("**/api/v1/admin/users?scope=staff&**", (route) =>
    route.fulfill({
      json: {
        status: "success",
        accounts: 0,
        total: 0,
        needAttention: 0,
        pages: 0,
        page: 1,
        roleCounts: {},
        users: [],
      },
    }),
  );
  await main.getByRole("link", { name: "Staff" }).click();
  await expect(page).toHaveURL(/users\/staff$/);
  await expect(main.getByRole("heading", { name: "No staff match these filters" })).toBeVisible();
});

test("tablet dashboard mirrors in Arabic and switches theme", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.route("**/api/v1/admin/dashboard?**", (route) => route.fulfill({ json: empty }));
  await page.getByRole("button", { name: "Start session" }).click();
  const grid = page.locator("main div[aria-busy=false]");
  await expect(grid).toHaveCSS("grid-template-columns", /^\S+ \S+$/);
  await page.getByRole("button", { name: "Dark mode" }).first().click();
  await page.getByRole("link", { name: "العربية" }).first().click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: "لوحة التحكم" })).toBeVisible();
  await expect(page.locator("main")).toContainText("الاختصارات");
  await expect(page.locator("aside:visible a[aria-current=page]")).toHaveText("لوحة التحكم");
});
test("support flags recover from an error and distinguish filtered empty results", async ({
  page,
}) => {
  await page.route("**/api/v1/admin/dashboard?**", (route) =>
    route.fulfill({ json: { ...empty, supportFlags: 0 } }),
  );
  let failed = true;
  await page.route("**/api/v1/admin/support-flags?**", (route) =>
    failed
      ? route.fulfill({ status: 503, json: { status: "error" } })
      : route.fulfill({
          json: {
            status: "success",
            owners: [],
            items: [],
            page: 1,
            pages: 1,
            total: 0,
            counts: { all: 0, open: 0, in_progress: 0, resolved: 0 },
          },
        }),
  );
  await page.getByRole("button", { name: "Start session" }).click();
  await page
    .locator("aside:visible")
    .getByRole("link", { name: /Support Flags/ })
    .click();
  const main = page.locator("main");
  await expect(main.getByText(/load support flags/)).toBeVisible();
  failed = false;
  await main.getByRole("button", { name: "Try again" }).click();
  await expect(main.getByText("No open flags")).toBeVisible();
  await main.getByLabel("Priority").selectOption("high");
  await expect(main.getByText("No flags match these filters")).toBeVisible();
});
test("support flag outcome dropdown requires a separate note and submits only a resolution", async ({
  page,
}) => {
  const id = "a".repeat(24),
    at = "2026-12-17T09:00:00Z",
    creator = { id: "test", name: "Admin" };
  const flag = {
    id,
    reference: "SF-1234",
    reason: "Verify access",
    priority: "high",
    status: "open",
    automatic: null,
    createdAt: at,
    // Only the owner can resolve it
    owner: creator,
    target: {
      type: "User",
      id: "b".repeat(24),
      name: "Test teacher",
      role: "teacher",
      status: "active",
    },
    description: "Check account",
    version: 1,
    creator,
    notes: [],
    history: [],
  };
  const writes: unknown[] = [];
  await page.route("**/api/v1/admin/dashboard?**", (r) => r.fulfill({ json: empty }));
  await page.route("**/api/v1/admin/support-flags**", async (r) => {
    const req = r.request();
    if (req.method() === "POST") {
      expect(req.url()).toContain("/" + id + "/resolve");
      writes.push(req.postDataJSON());
      return r.fulfill({
        json: { status: "success", flag: { id, status: "resolved", version: 2 } },
      });
    }
    if (req.url().endsWith(id))
      return r.fulfill({
        json: {
          status: "success",
          flag: {
            ...flag,
            resolution: writes.length
              ? { by: creator, at, outcome: "account_suspended", note: "Recorded only" }
              : null,
          },
          owners: [flag.owner],
          events: [],
        },
      });
    return r.fulfill({
      json: {
        status: "success",
        items: [flag],
        owners: [],
        counts: { all: 1, open: 1, in_progress: 0, resolved: 0 },
        page: 1,
        pages: 1,
        total: 1,
      },
    });
  });
  await page.getByRole("button", { name: "Start session" }).click();
  await page
    .locator("aside:visible")
    .getByRole("link", { name: /Support Flags/ })
    .click();
  await page.getByRole("button", { name: "Details Verify access" }).click();
  await page.getByRole("button", { name: "Resolve with a note" }).click();
  const dialog = page.getByRole("dialog"),
    select = dialog.getByRole("combobox"),
    submit = dialog.getByRole("button", { name: "Resolve", exact: true });
  await expect(select).toHaveValue("");
  await expect(select).toHaveAttribute("required", "");
  await expect(select.locator("option")).toHaveText([
    "Select an outcome",
    "Password changed",
    "Account recovered",
    "Account verified",
    "Account suspended",
    "Issue resolved",
    "No further action required",
    "False alarm",
    "Other",
  ]);
  await select.selectOption("account_suspended");
  await submit.click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByRole("textbox").fill("   ");
  await submit.click();
  expect(writes).toHaveLength(0);
  await dialog.getByRole("textbox").fill("Recorded only");
  await submit.click();
  await expect(page.getByText("Account suspended", { exact: true })).toBeVisible();
  expect(writes).toEqual([{ version: 1, outcome: "account_suspended", note: "Recorded only" }]);
});
