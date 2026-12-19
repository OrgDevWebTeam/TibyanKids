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
  await expect(main.getByText("Recording unavailable")).toBeVisible();
  await expect(main.getByRole("button", { name: "Meeting link" })).toBeVisible();
  await expect(main.getByRole("option", { name: "Past" })).toHaveCount(0);
  session.recordingAvailable = true;
  await main.getByRole("combobox").selectOption("live");
  await expect(main.getByText("No sessions match these filters")).toBeVisible();
  await main.getByRole("button", { name: "Clear filters" }).first().click();
  await main.getByRole("searchbox").first().fill("Test");
  const meeting = "https://meet.google.com/abc-defg-hij";
  const recording = "https://playback.example.org/private/lesson";
  for (const [kind, url] of [
    ["meeting", meeting],
    ["recording", recording],
  ] as const) {
    await page.route("**/sessions/" + session.id + "/links/" + kind, (r) =>
      r.fulfill({ json: { url } }),
    );
    await page.context().route(url, (r) => r.fulfill({ body: "Test" }));
  }
  async function verifyLinks() {
    for (const [name, url] of [
      ["Meeting link", meeting],
      ["Recording link", recording],
    ] as const) {
      const popup = page.waitForEvent("popup");
      await main.getByRole("button", { name }).click();
      const tab = await popup;
      await tab.waitForURL(url);
      expect(await tab.evaluate(() => window.opener === null)).toBe(true);
      await tab.close();
    }
  }
  await verifyLinks();
  await main.getByRole("button", { name: "Reading" }).click();
  await expect(main.getByText("Group session created")).toBeVisible();
  await verifyLinks();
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
  await expect(main.getByRole("button", { name: "Reading" })).toBeVisible();
  await expect(main.getByRole("button", { name: "رابط التسجيل" })).toBeVisible();
  await expect(main.getByRole("button", { name: "رابط الاجتماع" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
