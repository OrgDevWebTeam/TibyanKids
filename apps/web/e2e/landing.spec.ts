import { expect, type Page, test } from "@playwright/test";

// The public landing page (G01), with the plans from a mocked GET /api/v1/plans.

const items = [{ label: { en: "Children", ar: "الأطفال" }, count: 2, kind: "children" }];
const plan = (key: string, en: string, ar: string, monthlyCents: number) => ({
  key,
  name: { en, ar },
  tagline: { en: "", ar: "" },
  items,
  monthlyCents,
  yearlyCents: monthlyCents * 9,
});
const PLANS = {
  status: "success",
  currency: "USD",
  free: { name: { en: "Free", ar: "المجانية" }, tagline: { en: "", ar: "" }, items },
  plans: [plan("starter", "Starter", "البداية", 1000), plan("family", "Family", "العائلة", 2000)],
  cycles: [
    { key: "monthly", months: 1, discount: 0, customOnly: false },
    { key: "yearly", months: 12, discount: 25, customOnly: false },
  ],
};

async function open(page: Page, path = "/en") {
  await page.route("**/api/v1/plans", (route) => route.fulfill({ json: PLANS }));
  await page.goto(path);
}

test("the moon sets as the opening scrolls away, and stays with reduced motion", async ({
  page,
}) => {
  await open(page);
  const hero = page.locator("#lp-hero");
  await expect(hero.getByRole("link", { name: "Get started" })).toHaveAttribute(
    "href",
    "/en/sign-up",
  );
  await expect(hero.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/en/sign-in");
  const sunk = () =>
    page.locator(".lp-moon img").evaluate((moon) => {
      const sky = moon.parentElement as HTMLElement;
      return Math.round(moon.getBoundingClientRect().top - sky.getBoundingClientRect().top);
    });
  const start = await sunk();
  await page.mouse.wheel(0, 300);
  await expect.poll(sunk).toBeGreaterThan(start + 60);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await page.evaluate(() => window.scrollTo(0, 300));
  await page.waitForTimeout(300);
  expect(await sunk()).toBe(start);
});

test("the planets move on by themselves, and with the buttons", async ({ page }) => {
  await open(page);
  const slider = page.getByRole("region", { name: "Five learning planets" });
  await slider.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  await expect(slider.getByText("Planet 2 of 5: Arabic").first()).toBeVisible({ timeout: 9000 });
  await slider.getByRole("button", { name: "Previous planet" }).click();
  await slider.getByRole("button", { name: "Previous planet" }).click();
  await expect(slider.locator("[aria-live]")).toHaveText("Planet 5 of 5: Story");
});

test("with reduced motion the planets wait for the visitor", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  const slider = page.getByRole("region", { name: "Five learning planets" });
  await slider.scrollIntoViewIfNeeded();
  await page.waitForTimeout(5500);
  await expect(slider.getByText("Planet 1 of 5: Quran")).toBeVisible();
});

test("one home space shows at a time, chosen with the tabs", async ({ page }) => {
  await open(page);
  const homes = page.locator("#lp-ages");
  await expect(homes.getByRole("heading", { name: "Little Explorer" })).toBeVisible();
  await homes.getByRole("tab", { name: /Little Explorer/ }).press("ArrowRight");
  await expect(homes.getByRole("tab", { name: /Star Navigator/ })).toBeFocused();
  await expect(homes.getByRole("heading", { name: "Star Navigator" })).toBeVisible();
  await expect(homes.getByRole("heading", { name: "Little Explorer" })).toBeHidden();
});

test("the plans are the API's, by the month or the year", async ({ page }) => {
  await open(page);
  const plans = page.locator("#lp-plans");
  const family = plans.getByRole("listitem").filter({ hasText: "Choose Family" });
  await expect(family).toContainText("$20");
  await expect(family).toContainText("Recommended");
  await plans.getByText("Yearly").click();
  await expect(family).toContainText("$180");
  await expect(family).toContainText("$15");
  await family.getByRole("link", { name: "Choose Family" }).click();
  await expect(page).toHaveURL(/\/en\/sign-up/);
});

test("a discount the admin gives a plan shows with the price before it", async ({ page }) => {
  const [starter, family] = PLANS.plans;
  const cheaper = {
    ...family,
    monthlyCents: 1600,
    yearlyCents: 14400,
    discount: 20,
    fullMonthlyCents: 2000,
    fullYearlyCents: 18000,
  };
  await page.route("**/api/v1/plans", (route) =>
    route.fulfill({ json: { ...PLANS, plans: [starter, cheaper] } }),
  );
  await page.goto("/en");
  const plans = page.locator("#lp-plans");
  const card = plans.getByRole("listitem").filter({ hasText: "Choose Family" });
  await expect(card).toContainText("$16");
  await expect(card.locator("s")).toContainText("$20");
  await expect(card).toContainText("Save 20%");
  await plans.getByText("Yearly").click();
  await expect(card.locator("s")).toContainText("$180");
  await expect(plans.locator("s")).toHaveCount(1);
});

test("when the plans do not load, the visitor can try again", async ({ page }) => {
  await page.route("**/api/v1/plans", (route) => route.fulfill({ status: 503, json: {} }));
  await page.goto("/en");
  const failed = page.locator("#lp-plans").getByRole("alert");
  await expect(failed).toBeVisible();
  await page.unroute("**/api/v1/plans");
  await page.route("**/api/v1/plans", (route) => route.fulfill({ json: PLANS }));
  await failed.getByRole("button").click();
  await expect(page.getByRole("link", { name: "Choose Family" })).toBeVisible();
});

test("the footer's Help opens the terms, at child safety or at the top", async ({ page }) => {
  await open(page);
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByText(/Company|About us|Our teachers|Careers|Help centre/)).toHaveCount(
    0,
  );
  await footer.getByRole("link", { name: "Child safety" }).click();
  await expect(page).toHaveURL(/\/en\/terms#terms-contact$/);
  const clause = page.getByText(/If anything worries you about a child's safety/);
  await expect(clause).toBeInViewport();
  // The link works on its own too
  await page.reload();
  await expect(clause).toBeInViewport();

  await page.goto("/en");
  // The privacy policy and the terms are one link to one page
  await expect(footer.getByRole("link", { name: /Privacy|Terms/i })).toHaveCount(1);
  await footer.getByRole("link", { name: "Privacy policy and terms" }).click();
  await expect(page).toHaveURL(/\/en\/terms$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
});

test("the footer shows only the contact details that an admin saved", async ({ page }) => {
  let saved: Record<string, string | null> = {
    supportEmail: "hello@tibyan.test",
    instagramUrl: "https://instagram.com/tibyan.test",
    youtubeUrl: "https://youtube.com/@tibyan-test",
    facebookUrl: "https://facebook.com/tibyan.test",
    whatsappNumber: "+12025550100",
  };
  await page.route("**/api/v1/platform", (route) => route.fulfill({ json: saved }));
  await open(page);
  const footer = page.getByRole("contentinfo");
  for (const [name, address] of [
    // Many computers have no email app
    ["hello@tibyan.test", "https://mail.google.com/mail/?view=cm&fs=1&to=hello%40tibyan.test"],
    ["Instagram", "https://instagram.com/tibyan.test"],
    ["YouTube", "https://youtube.com/@tibyan-test"],
    ["Facebook", "https://facebook.com/tibyan.test"],
    ["WhatsApp", "https://wa.me/12025550100"],
  ] as const) {
    const link = footer.getByRole("link", { name, exact: true });
    await expect(link).toHaveAttribute("href", address);
    await expect(link).toHaveAttribute("target", "_blank");
  }

  // Some of them
  saved = { supportEmail: null, instagramUrl: null, whatsappNumber: "+12025550100" };
  await page.reload();
  await expect(footer.getByRole("link", { name: "WhatsApp" })).toBeVisible();
  await expect(footer.getByRole("link", { name: /@|Instagram|YouTube|Facebook/ })).toHaveCount(0);

  // None: no empty Contact column either
  saved = { supportEmail: null };
  const answered = page.waitForResponse("**/api/v1/platform");
  await page.reload();
  await answered;
  await expect(footer.getByRole("heading", { name: "Help" })).toBeVisible();
  await expect(footer.getByRole("heading", { name: "Contact" })).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });

  test("the footer's email opens the phone's email app", async ({ page }) => {
    await page.route("**/api/v1/platform", (route) =>
      route.fulfill({ json: { supportEmail: "hello@tibyan.test" } }),
    );
    await open(page);
    await expect(page.getByRole("link", { name: "hello@tibyan.test" })).toHaveAttribute(
      "href",
      "mailto:hello@tibyan.test",
    );
  });
});

for (const width of [390, 1280])
  test(`the terms page switches between light and dark at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/en/terms");
    // No blank, such as "[DATE]", is left to fill in
    await expect(page.locator("article")).toContainText("Provider: Tibyan Kids");
    await expect(page.locator("article")).not.toContainText("[");
    const root = page.locator("html");
    const dark = page.getByRole("button", { name: "Dark mode" });
    await expect(dark).toHaveAttribute("aria-pressed", "false");
    await dark.click();
    await expect(root).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(dark).toHaveAttribute("aria-pressed", "true");
    await dark.click();
    await expect(root).not.toHaveAttribute("data-theme", "dark");
  });

for (const [path, width] of [
  ["/en", 360],
  ["/ar", 360],
  ["/ar", 768],
  ["/en", 1180],
] as const)
  test(`${path} fits a screen ${width}px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page, path);
    await expect(page.locator(".lp-plan")).toHaveCount(3);
    const wider = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(wider).toBe(0);
  });
