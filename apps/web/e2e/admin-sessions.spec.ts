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

test("Sessions retries a failure and preserves filters through detail history and RTL", async ({
  page,
}) => {
  await page.route("**/api/v1/admin/dashboard?**", (r) => r.fulfill({ json: empty }));
  const session = {
    id: "a".repeat(24),
    type: "group",
    teacher: "Test teacher",
    title: "Reading",
    children: 4,
    startsAt: "2026-11-01T12:00:00Z",
    minutes: 30,
    state: "completed",
    meeting: "historical",
    recordingAvailable: false,
    recordingUrl: null,
  };
  let offline = true;
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/admin/sessions?**", async (r) => {
    if (offline) {
      await gate;
      return r.fulfill({ status: 503, json: {} });
    }
    const state = new URL(r.request().url()).searchParams.get("state");
    const items = state === "live" ? [] : [session];
    return r.fulfill({
      json: { items, total: 1, filtered: items.length, pages: items.length, timeZone: "UTC" },
    });
  });
  await page.route("**/api/v1/admin/sessions/" + session.id, (r) =>
    r.fulfill({
      json: { session, activity: [{ event: "created", at: session.startsAt }], timeZone: "UTC" },
    }),
  );
  await page.getByRole("button", { name: "Start session" }).click();
  await page.locator("aside:visible").getByRole("link", { name: "Sessions" }).click();
  const main = page.locator("main");
  await expect(main.locator("[aria-busy=true]")).toBeVisible();
  release();
  await expect(main.getByText("Couldn’t load sessions")).toBeVisible();
  offline = false;
  await main.getByRole("button", { name: "Try again" }).click();
  await expect(main.getByText("No recording")).toBeVisible();
  await expect(main.getByRole("option", { name: "Past" })).toHaveCount(0);
  session.recordingAvailable = true;
  await main.getByRole("combobox").selectOption("live");
  await expect(main.getByText("No sessions match these filters")).toBeVisible();
  await main.getByRole("button", { name: "Clear filters" }).first().click();
  await main.getByRole("searchbox").first().fill("Test");
  await page.route("**/sessions/" + session.id + "/parents", (r) =>
    r.fulfill({ json: { seats: 8, parents: [] } }),
  );
  await page.route("**/sessions/" + session.id + "/links/recording", (r) =>
    r.fulfill({ status: 201, json: { token: "watch-token" } }),
  );
  await page.route("**/api/v1/session-videos?**", (r) => r.fulfill({ body: "" }));
  async function verifyView() {
    const asked = page.waitForRequest("**/api/v1/session-videos?token=watch-token");
    await main.getByRole("button", { name: "View: Reading" }).click();
    await asked;
    const dialog = page.getByRole("dialog", { name: "Reading" });
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
  }
  await verifyView();
  await main.getByRole("button", { name: "Reading", exact: true }).click();
  await expect(main.getByText("Group session created")).toBeVisible();
  await expect(main.getByText(session.id, { exact: true })).toBeVisible();
  await verifyView();
  await expect(main.getByRole("link")).toHaveCount(0);
  await page.goBack();
  await expect(main.getByRole("searchbox").first()).toHaveValue("Test");
  await page.goForward();
  await expect(main.getByText("Session details")).toBeVisible();
  await page.goBack();
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.getByRole("button", { name: "Dark mode" }).first().click();
  await page.getByRole("link", { name: "العربية" }).first().click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(main.getByRole("button", { name: "Reading", exact: true })).toBeVisible();
  await expect(main.getByRole("button", { name: "عرض: Reading" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("each session has the one button that fits its state", async ({ page }) => {
  const item = (n: number, state: string, title: string, over: object) => ({
    id: String(n).repeat(24),
    type: "group",
    teacher: "Test teacher",
    title,
    children: 2,
    startsAt: "2026-11-01T12:00:00Z",
    minutes: 30,
    state,
    meeting: "unavailable",
    recordingAvailable: false,
    ...over,
  });
  const items = [
    item(1, "live", "Live one", { meeting: "open" }),
    item(2, "upcoming", "Next one", { meeting: "scheduled" }),
    item(3, "completed", "Recorded one", { meeting: "historical", recordingAvailable: true }),
    item(4, "completed", "Not recorded", { meeting: "historical" }),
    item(5, "cancelled", "Cancelled one", {}),
  ];
  await page.route("**/api/v1/admin/dashboard?**", (r) => r.fulfill({ json: empty }));
  await page.route("**/api/v1/admin/sessions?**", (r) =>
    r.fulfill({ json: { items, total: 5, filtered: 5, pages: 1, timeZone: "UTC" } }),
  );
  const url = "https://meet.google.com/abc-defg-hij";
  await page.route("**/api/v1/admin/sessions/*/room", (r) =>
    r.fulfill({ json: { room: { provider: "google_meet", url, opensAt: "", closesAt: "" } } }),
  );
  await page.context().route(url, (r) => r.fulfill({ body: "Meet" }));
  await page.getByRole("button", { name: "Start session" }).click();
  await page.locator("aside:visible").getByRole("link", { name: "Sessions" }).click();
  const main = page.locator("main");
  const row = (name: string) => main.getByRole("row").filter({ hasText: name });
  for (const name of ["Live one", "Next one"]) {
    const popup = page.waitForEvent("popup");
    await row(name)
      .getByRole("button", { name: "Open: " + name })
      .click();
    const tab = await popup;
    await tab.waitForURL(url);
    expect(await tab.evaluate(() => window.opener === null)).toBe(true);
    await tab.close();
  }
  await expect(row("Recorded one").getByRole("button", { name: /^View/ })).toBeVisible();
  // Only the title and the children are buttons on the other two
  await expect(row("Not recorded").getByRole("button")).toHaveCount(2);
  await expect(row("Not recorded")).toContainText("No recording");
  await expect(row("Cancelled one").getByRole("button")).toHaveCount(2);
});

test("a full group shows its hundred parents by pages, with a search", async ({ page }) => {
  const session = {
    id: "a".repeat(24),
    type: "group",
    teacher: "Test teacher",
    title: "Full group",
    children: 100,
    startsAt: "2026-11-01T12:00:00Z",
    minutes: 30,
    state: "upcoming",
    meeting: "scheduled",
    recordingAvailable: false,
  };
  const parents = Array.from({ length: 99 }, (_, i) => ({
    id: "p" + i,
    name: "Parent " + String(i + 1).padStart(2, "0"),
    email: `parent${i + 1}@example.org`,
    children: i === 0 ? 2 : 1,
  }));
  await page.route("**/api/v1/admin/dashboard?**", (r) => r.fulfill({ json: empty }));
  await page.route("**/api/v1/admin/sessions?**", (r) =>
    r.fulfill({ json: { items: [session], total: 1, filtered: 1, pages: 1, timeZone: "UTC" } }),
  );
  await page.route("**/api/v1/admin/sessions/" + session.id, (r) =>
    r.fulfill({ json: { session, activity: [], timeZone: "UTC" } }),
  );
  await page.route("**/sessions/" + session.id + "/parents", (r) =>
    r.fulfill({ json: { seats: 100, parents } }),
  );
  await page.getByRole("button", { name: "Start session" }).click();
  await page.locator("aside:visible").getByRole("link", { name: "Sessions" }).click();
  await page.getByRole("button", { name: /^Parents who booked: Full group/ }).click();
  // The number of children goes straight to the parents
  const section = page.getByRole("region", { name: "Parents who booked" });
  await expect(section.getByRole("heading")).toBeFocused();
  await expect(section.getByRole("heading")).toBeInViewport();
  await expect(section.getByText("100 / 100")).toBeVisible();
  await expect(section.locator("tbody tr")).toHaveCount(8);
  await expect(section.getByRole("row", { name: /Parent 01/ })).toContainText("2");
  await section.getByRole("button", { name: "13", exact: true }).click();
  await expect(section.locator("tbody tr")).toHaveCount(3);
  await section.getByRole("searchbox").fill("parent42@");
  await expect(section.locator("tbody tr")).toHaveCount(1);
  await expect(section.getByText("Parent 42", { exact: true })).toBeVisible();
  await section.getByRole("searchbox").fill("nobody");
  await expect(section.getByText("No parent matches this search.")).toBeVisible();
});
