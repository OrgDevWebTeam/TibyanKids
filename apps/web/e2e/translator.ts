import { type Page } from "@playwright/test";

/**
 * The content admin's translator, mocked: every text comes back with its language before it. Call
 * it after the page's other routes, so it answers first.
 */
export async function mockTranslator(page: Page) {
  await page.route("**/api/v1/content/translate", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { available: true } });
    const { to, texts } = route.request().postDataJSON() as { to: string; texts: string[] };
    return route.fulfill({ json: { texts: texts.map((text) => `[${to}] ${text}`) } });
  });
}
