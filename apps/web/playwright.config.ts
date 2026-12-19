import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  // The app saves the device's time zone, so the tests run in one place everywhere
  use: { baseURL: "http://localhost:3000", trace: "on-first-retry", timezoneId: "Asia/Amman" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      // CI gets its settings from the workflow; on your laptop, load apps/api/.env
      command: process.env.CI
        ? "pnpm --filter @tibyan/api start"
        : "pnpm --filter @tibyan/api start:local",
      port: 5000,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: "pnpm --filter @tibyan/web dev",
      url: "http://localhost:3000",
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
