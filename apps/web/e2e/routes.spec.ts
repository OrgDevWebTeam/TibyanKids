import { test, expect } from "@playwright/test";

// The area() loader in router.tsx sends visitors without a session away.
for (const path of ["dashboard", "child-pin", "today"]) {
  test(`/en/${path} is not shown without a session`, async ({ page }) => {
    await page.goto(`/en/${path}`);
    await expect(page).toHaveURL((url) => !url.pathname.endsWith(`/${path}`));
  });
}

test("English sign-in page shows a form", async ({ page }) => {
  await page.goto("/en/sign-in");
  await expect(page.locator("form")).toBeVisible();
});

test("Arabic sign-in page is RTL", async ({ page }) => {
  await page.goto("/ar/sign-in");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
});

test("an unknown address shows the not-found page", async ({ page }) => {
  await page.goto("/en/this-page-does-not-exist");
  await expect(page.getByRole("heading").first()).toBeVisible();
});
