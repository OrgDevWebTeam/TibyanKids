import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Takes a picture at the end of every browser test, to compare the pages before and after the refactor:
//   npx playwright test -c playwright.screenshots.config.ts
// The pictures go to backups/ (not in git); tools/refactor/screenshots.mjs compares two folders.
export default defineConfig(base, {
  outputDir: `../../backups/refactor/${process.env.SHOTS_NAME ?? "after"}`,
  use: {
    screenshot: "on",
    trace: "off",
    // SHOTS_URL: a built website, so the code can be edited while the tests run
    baseURL: process.env.SHOTS_URL ?? "http://localhost:3000",
  },
});
