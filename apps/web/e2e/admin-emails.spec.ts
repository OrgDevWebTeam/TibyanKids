import { expect, test, type Page } from "./test";
import { openSignedIn } from "./admin-session";

// The Emails page and the link that stops product news, with a mocked API. The rules are tested in
// apps/api/tests/features/admin/admin-emails.test.js.
const EMAILS = {
  real: true,
  publicLinks: true,
  automatic: {
    since: "2026-12-01T00:00:00.000Z",
    kinds: [
      { kind: "receipt", sent: 12, failed: 1, lastSentAt: "2026-12-20T10:00:00.000Z" },
      { kind: "lesson_starting", sent: 0, failed: 0, lastSentAt: null },
    ],
  },
  readers: 2,
  limits: { subject: 120, body: 3000, label: 40, url: 500, people: 100 },
  plans: [
    { key: "free", name: { en: "Free", ar: "المجانية" } },
    { key: "family", name: { en: "Family", ar: "العائلة" } },
  ],
  coupons: [{ code: "WELCOME20", percent: 20 }],
  news: [
    {
      id: "1".repeat(24),
      kind: "offer",
      audience: "people",
      coupon: "WELCOME20",
      subject: "A new planet",
      status: "sent",
      total: 5,
      sent: 4,
      failed: 1,
      createdAt: "2026-12-20T10:00:00.000Z",
    },
  ],
};
const user = (n: number, status: string) => ({
  id: String(n).repeat(24),
  name: `Person ${n}`,
  email: `person${n}@example.com`,
  role: "parent",
  status,
});

async function open(page: Page, { locale = "en", readers = 2 } = {}) {
  const sent: { path: string; body: Record<string, unknown> | null }[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/api/v1/admin", "");
    if (request.method() === "POST" && path !== "/emails/news/count")
      sent.push({ path, body: request.postDataJSON() as Record<string, unknown> | null });
    if (path === "/reauthentication")
      return route.fulfill({ json: { confirmationId: "one-time", remainingMs: 60000 } });
    if (path === "/emails") return route.fulfill({ json: { ...EMAILS, readers } });
    if (path === "/emails/news/count") {
      const { audience } = request.postDataJSON() as { audience: { ids?: string[] } };
      return route.fulfill({ json: { total: audience.ids?.length ?? readers } });
    }
    if (path === "/emails/people")
      return route.fulfill({
        json: {
          people: [
            { ...user(1, "active"), plan: EMAILS.plans[1]!.name, productNews: true, offers: true },
            { ...user(2, "active"), plan: EMAILS.plans[0]!.name, productNews: false, offers: true },
          ],
        },
      });
    if (path.startsWith("/emails/news")) return route.fulfill({ status: 201, json: {} });
    if (path === "/users") {
      const status = url.searchParams.get("status")!;
      const users = status === "suspended" ? [user(1, status), user(2, status)] : [];
      return route.fulfill({ json: { users, pages: 1 } });
    }
    if (path === `/users/${"2".repeat(24)}/status-email`)
      return route.fulfill({ status: 409, json: { error: "not_verified" } });
    if (path.endsWith("/status-email")) return route.fulfill({ json: { status: "success" } });
    return route.fulfill({ status: 503, json: {} });
  });
  await openSignedIn(page, `/${locale}/admin/emails`, "admin", "platform_admin");
  return sent;
}

test("writes product news, tests it, and sends it with the password", async ({ page }) => {
  const sent = await open(page);
  const form = page.getByRole("form", { name: "Write an email" });
  await expect(form.getByText("2 people will get this email")).toBeVisible();
  await form.getByRole("button", { name: "Send", exact: true }).click();
  await expect(form.getByText("Write this too.")).toHaveCount(2);
  expect(sent).toEqual([]);

  await form.getByLabel("Subject").fill("New");
  await form.getByLabel("Message", { exact: true }).fill("Hello\n\nAgain");
  await form.getByLabel("Add a button").check();
  await form.getByLabel("Button text").fill("Open");
  await form.getByLabel("Button link").fill("http://example.com");
  await form.getByRole("button", { name: "Send me a test" }).click();
  await expect(form.getByText("Enter an address that starts with https://")).toBeVisible();
  await form.getByLabel("Button link").fill("https://example.com/new");
  await form.getByRole("button", { name: "Send me a test" }).click();
  await expect(form.getByText(/^Sent to your own email/)).toBeVisible();
  const news = {
    kind: "news",
    audience: { type: "all" },
    coupon: null,
    subject: "New",
    body: "Hello\n\nAgain",
    link: { label: "Open", url: "https://example.com/new" },
  };
  expect(sent).toEqual([{ path: "/emails/news/test", body: news }]);

  await form.getByRole("button", { name: "Send", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("2 people will get this email")).toBeVisible();
  await dialog.getByLabel("Your password").fill("secret");
  await dialog.getByRole("button", { name: "Confirm and apply" }).click();
  await dialog.getByRole("button", { name: "Done" }).click();
  expect(sent.at(-1)).toEqual({
    path: "/emails/news",
    body: { ...news, password: "secret", confirmationId: "one-time" },
  });
  // Ready for the next one
  await expect(page.getByLabel("Subject")).toHaveValue("");
});

test("sends a coupon to a chosen person, and a message to one without product news", async ({
  page,
}) => {
  const sent = await open(page);
  const form = page.getByRole("form", { name: "Write an email" });
  await form.getByLabel("Subject").fill("For you");
  await form.getByLabel("Message", { exact: true }).fill("A gift");
  await form.getByRole("button", { name: "Chosen people" }).click();
  await form.getByRole("button", { name: "Send", exact: true }).click();
  await expect(form.getByText("Choose who gets it.")).toBeVisible();
  await form.getByLabel("Find people").fill("person");
  await expect(form.getByText("person1@example.com · Family")).toBeVisible();
  // News says who it will not reach; an offer reaches them too
  const off = form.getByText("Product news is off, so news won’t reach them.");
  await expect(off).toHaveCount(1);
  await form.getByRole("button", { name: "An offer with a coupon" }).click();
  await expect(off).toHaveCount(0);
  await form.getByRole("button", { name: "Add person1@example.com" }).click();
  await form.getByLabel("Coupon").selectOption("WELCOME20");
  await expect(form.getByText("1 person will get this email")).toBeVisible();
  await form.getByRole("button", { name: "Send me a test" }).click();
  await expect(form.getByText(/^Sent to your own email/)).toBeVisible();
  const [one, two] = ["1".repeat(24), "2".repeat(24)];
  expect(sent.at(-1)!.body).toMatchObject({
    kind: "offer",
    audience: { type: "people", ids: [one] },
    coupon: "WELCOME20",
  });

  await form.getByRole("button", { name: "A message about an account" }).click();
  await expect(form.getByLabel("Coupon")).toHaveCount(0);
  await form.getByRole("button", { name: "Add person2@example.com" }).click();
  await form.getByRole("button", { name: "Remove person1@example.com" }).click();
  await form.getByRole("button", { name: "Send me a test" }).click();
  await expect(form.getByText(/^Sent to your own email/)).toBeVisible();
  expect(sent.at(-1)!.body).toMatchObject({
    kind: "message",
    audience: { type: "people", ids: [two] },
    coupon: null,
  });
});

test("shows what was sent, and news can be sent without readers", async ({ page }) => {
  await open(page, { readers: 0 });
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeEnabled();
  await expect(page.getByText(/^Nobody you picked has product news on/)).toBeVisible();
  const item = page.getByRole("list", { name: "Emails written by admins" }).getByRole("listitem");
  await expect(item).toContainText("A new planet");
  await expect(item).toContainText("4 of 5 sent");
  await expect(item).toContainText("Chosen people · WELCOME20");
  await expect(item).toContainText("1 could not be sent");
  const automatic = page.getByRole("list", { name: "Automatic emails" }).getByRole("listitem");
  await expect(automatic.first()).toContainText("Payment receipts");
  await expect(automatic.first()).toContainText("12 sentFailed tries: 1");
  await expect(automatic.nth(1)).toContainText("Session reminders0 sent");
  await expect(page.getByText(/^No email service is set up/)).toHaveCount(0);
});

test("the numbers go up by themselves, and never say sent when nobody got it", async ({ page }) => {
  await open(page);
  const news = (more: object) => ({
    json: { ...EMAILS, publicLinks: false, news: [{ ...EMAILS.news[0], kind: "news", ...more }] },
  });
  let step: "sending" | "down" | "over" = "sending";
  let refused = 0;
  await page.route("**/api/v1/admin/emails", (route) => {
    if (step === "sending")
      return route.fulfill(news({ status: "sending", audience: "all", sent: 1, failed: 0 }));
    // One refresh that fails changes nothing on the page
    if (step === "down") {
      refused += 1;
      return route.fulfill({ status: 503, json: {} });
    }
    return route.fulfill(news({ audience: "all", sent: 0, failed: 5 }));
  });
  await page.reload();
  const item = page.getByRole("list", { name: "Emails written by admins" }).getByRole("listitem");
  await expect(item).toContainText("Everyone with product news on");
  await expect(item).toContainText("Sending");
  await expect(page.getByText(/^The links in emails point to this computer/)).toBeVisible();
  await page.getByLabel("Subject").fill("Half written");
  step = "down";
  await expect.poll(() => refused, { timeout: 15_000 }).toBeGreaterThan(0);
  await expect(item).toContainText("Sending");
  step = "over";
  await expect(item).toContainText("Not sent", { timeout: 15_000 });
  await expect(page.getByLabel("Subject")).toHaveValue("Half written");
});

test("sends the email about a closed account again", async ({ page }) => {
  const sent = await open(page);
  await page.getByRole("button", { name: "Send email again: person1@example.com" }).click();
  await expect(page.getByText(/^Email sent to .*person1@example\.com/)).toBeVisible();
  expect(sent).toEqual([{ path: `/users/${"1".repeat(24)}/status-email`, body: null }]);
  await page.getByRole("button", { name: "Send email again: person2@example.com" }).click();
  await expect(page.getByText(/^This person never confirmed their email/)).toBeVisible();
  await page.getByRole("button", { name: "Deactivated", exact: true }).click();
  await expect(page.getByText("No deactivated accounts.")).toBeVisible();
});

for (const [locale, width] of [
  ["en", 390],
  ["ar", 390],
  ["ar", 1280],
] as const) {
  test(`fits in ${locale} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, { locale });
    const form = page.getByRole("form");
    await form
      .getByRole("button", { name: locale === "ar" ? "أشخاص محددون" : "Chosen people" })
      .click();
    await form.getByRole("searchbox").fill("person");
    await form.getByRole("button", { name: /person1@/ }).click();
    const wider = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(wider).toBeLessThanOrEqual(0);
  });
}

test("the link in the email stops product news only after a click", async ({ page }) => {
  const sent: unknown[] = [];
  let status = 503;
  await page.route("**/api/v1/product-news/stop", (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ status, json: {} });
  });
  await page.goto("/en/stop-news#the-token");
  const stop = page.getByRole("button", { name: "Stop product news" });
  await expect(stop).toBeVisible();
  expect(sent).toEqual([]);
  await stop.click();
  await expect(page.getByText("We couldn’t save this. Please try again.")).toBeVisible();
  status = 200;
  await stop.click();
  await expect(page.getByRole("heading", { name: "Product news is off" })).toBeVisible();
  expect(sent).toEqual([{ token: "the-token" }, { token: "the-token" }]);
});

test("the link of an offer stops offers", async ({ page }) => {
  await page.goto("/en/stop-news#offers.the-token");
  await expect(page.getByRole("button", { name: "Stop offers" })).toBeVisible();
});

test("a link without its token says so", async ({ page }) => {
  await page.goto("/ar/stop-news");
  await expect(page.getByRole("heading", { name: "هذا الرابط لا يعمل" })).toBeVisible();
});
