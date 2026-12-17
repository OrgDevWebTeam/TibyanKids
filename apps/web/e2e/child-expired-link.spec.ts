import { test, expect, type Page } from "@playwright/test";

// "Entry · Expired link" (Figma "Child World · 6–8", section 1c): a QR code the API refuses.
// The API is mocked and the codes are synthetic.

async function refuseCodes(page: Page) {
  const tries: unknown[] = [];
  await page.route("**/api/v1/**", (route) => {
    if (new URL(route.request().url()).pathname === "/api/v1/auth/child-login") {
      tries.push(route.request().postDataJSON());
    }
    return route.fulfill({ status: 401, json: { status: "fail", message: "Not valid" } });
  });
  return tries;
}

test.describe("Expired sign-in link", () => {
  test("says so, and tries the same code again", async ({ page }) => {
    const tries = await refuseCodes(page);
    await page.setViewportSize({ width: 1440, height: 1024 });
    await page.goto("/en/child-login#e2e-code-1");

    await expect(page.getByRole("heading", { name: "This link has expired" })).toBeVisible();
    await expect(page.getByText("Ask a grown-up to make you a new one.")).toBeVisible();
    await expect(
      page.getByText("A parent can make a new QR code from the parent dashboard."),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/en\/child-login$/);

    // The card of the Desktop frame: 560×464.
    const card = await page.locator(".cw-sleep").locator("..").boundingBox();
    expect([card?.width, card?.height]).toEqual([560, 464]);

    const before = tries.length;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect.poll(() => tries.length).toBe(before + 1);
    expect(tries.at(-1)).toEqual({ code: "e2e-code-1" });
    await expect(page.getByRole("heading", { name: "This link has expired" })).toBeVisible();
  });

  test("Arabic on a phone, and the language switch", async ({ page }) => {
    await refuseCodes(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/ar/child-login#e2e-code-1");

    await expect(page.getByRole("heading", { name: "انتهت صلاحية هذا الرابط" })).toBeVisible();
    const card = await page.locator(".cw-sleep").locator("..").boundingBox();
    expect(card?.width).toBe(342);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(wide).toBe(390);

    await page.getByRole("link", { name: "English" }).click();
    await expect(page.getByRole("heading", { name: "This link has expired" })).toBeVisible();
  });

  test("without a code there is nothing to try again", async ({ page }) => {
    await refuseCodes(page);
    await page.goto("/en/child-login");
    await expect(page.getByRole("heading", { name: "This link has expired" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  });
});
