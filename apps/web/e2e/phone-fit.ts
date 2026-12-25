import { expect, type Locator, type Page } from "@playwright/test";

/** On a phone, upright and sideways, each of these is on the screen without scrolling. */
export async function fitsPhones(page: Page, ...shown: Locator[]) {
  const before = page.viewportSize()!;
  // Open first: a page that opens on an upright phone also asks to turn it (rotate-prompt.tsx)
  for (const item of shown) await expect(item).toBeVisible({ timeout: 15_000 });
  for (const [width, height] of [
    [390, 844],
    [360, 640],
    [844, 390],
    [667, 375],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const item of shown) {
      await expect(item, `${width}x${height}`).toBeInViewport({ ratio: 1 });
      // Nor inside it: a card too tall for the screen scrolls
      const hidden = await item.evaluate((node) => node.scrollHeight - node.clientHeight);
      expect(hidden, `${width}x${height}`).toBeLessThanOrEqual(1);
    }
    const over = await page.evaluate(() => {
      const { scrollWidth, clientWidth, scrollHeight, clientHeight } = document.documentElement;
      return { x: scrollWidth - clientWidth, y: scrollHeight - clientHeight };
    });
    expect(over, `${width}x${height}`).toEqual({ x: 0, y: 0 });
  }
  await page.setViewportSize(before);
}
