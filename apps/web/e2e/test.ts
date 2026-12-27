import { test as base } from "@playwright/test";

export * from "@playwright/test";

/** The browser tests run without the pet's voice, as on GitHub: its clips are not in the repository. */
export const test = base.extend({
  context: async ({ context }, use) => {
    await context.route(/\/assets\/(quran-voice|auth)\/[^?]*\.mp3$/, (route) => route.abort());
    await use(context);
  },
});
