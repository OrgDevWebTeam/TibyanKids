import { test, expect } from "@playwright/test";

const empty = {
  status: "success",
  timeZone: "UTC",
  asOf: "2026-12-17T09:00:00Z",
  needAttention: { total: 0, pending: 0, suspended: 0 },
  reports: { open: 0, new: 0, newBefore: 0 },
  highRisk: { last24Hours: 0, dayBefore: 0, recent: [] },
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
      json: days === "7" ? empty : { ...empty, reports: { open: 3, new: 4, newBefore: 2 } },
    });
  });
  await page.getByRole("button", { name: "Start session" }).click();
  const main = page.locator("main");
  await expect(main.locator("div[aria-busy=true]")).toBeVisible();
  release();
  await expect(main.getByText("Couldn’t load dashboard data")).toBeVisible();
  offline = false;
  await main.getByRole("button", { name: "Try again" }).click();
  await expect(main.getByText("No events yet")).toHaveCount(2);
  await expect(main.getByText("Activity by role is not recorded.")).toBeVisible();
  await expect(main.getByLabel("Period")).toHaveValue("7");
  await main.getByLabel("Period").selectOption("30");
  await expect(main.getByText(/100%/)).toBeVisible();
  await expect(main.getByText("Teacher Assignments")).toHaveCount(0);
  await expect(main.getByText("Reward Rules")).toHaveCount(0);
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
    "/en/admin/audit",
  );
  await main.getByRole("link", { name: "Staff" }).click();
  await expect(page).toHaveURL(/users\/staff$/);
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
