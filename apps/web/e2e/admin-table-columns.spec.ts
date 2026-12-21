import { expect, test, type Page } from "@playwright/test";
import { openSignedIn } from "./admin-session";

// Every table's columns can be resized (src/components/resizable-table.tsx), shown on Customers.

const users = ["Amina", "Huda"].map((name, i) => ({
  id: String(i + 1).repeat(24),
  name,
  email: name.toLowerCase() + ".a.rather.long.address@example.org",
  role: "parent",
  status: "active",
  lastActiveAt: null,
  flags: [],
}));

async function openCustomers(page: Page, locale: string) {
  await page.route("**/api/v1/admin/**", (r) => r.fulfill({ status: 503, json: {} }));
  await page.route("**/api/v1/admin/users?**", (r) =>
    r.fulfill({ json: { accounts: 2, needAttention: 0, total: 2, page: 1, pages: 1, users } }),
  );
  await openSignedIn(page, `/${locale}/admin/users/customers`, "admin", "platform_admin");
  await expect(page.locator("main tbody tr")).toHaveCount(2);
}

const widthOf = async (page: Page, column: number) =>
  (await page.locator("main thead th").nth(column).boundingBox())!.width;

for (const [locale, sign] of [
  ["en", 1],
  ["ar", -1],
] as const) {
  test(`dragging a heading's edge resizes its column (${locale})`, async ({ page }) => {
    await openCustomers(page, locale);
    const handle = page.locator("main").getByRole("separator").nth(2);
    const [before, neighbour] = [await widthOf(page, 2), await widthOf(page, 3)];
    const box = (await handle.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + sign * 120, y, { steps: 5 });
    await page.mouse.up();
    expect(await widthOf(page, 2)).toBeCloseTo(before + 120, -1);
    expect(await widthOf(page, 3)).toBeCloseTo(neighbour, -1);
    // The page itself never scrolls sideways, and the browser remembers the width
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.reload();
    await expect(page.locator("main tbody tr")).toHaveCount(2);
    expect(await widthOf(page, 2)).toBeCloseTo(before + 120, -1);
    await handle.dblclick();
    expect(await widthOf(page, 2)).toBeCloseTo(before, -1);
  });
}

test("the keyboard resizes a column, and the whole user ID shows on one line", async ({ page }) => {
  await openCustomers(page, "en");
  const main = page.locator("main");
  const id = main.getByText(users[0]!.id);
  expect((await id.boundingBox())!.height).toBeLessThan(25);
  // Every column fits beside it, without scrolling
  const fits = () =>
    main.locator("table").evaluate((table) => {
      const box = table.parentElement!;
      return box.scrollWidth <= box.clientWidth;
    });
  expect(await fits()).toBe(true);
  const handle = main.getByRole("separator", { name: "Resize column: Name" });
  const before = await widthOf(page, 2);
  await handle.focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  expect(await widthOf(page, 2)).toBeCloseTo(before - 32, -1);
  await page.keyboard.press("Enter");
  expect(await widthOf(page, 2)).toBeCloseTo(before, -1);
});
