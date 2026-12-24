import { defineConfig, devices } from "@playwright/test";

/**
 * Browser tests for the app shell. They run against a server you start yourself,
 * with the dev sign-in bypass on (see docs/testing.md):
 *   npm run dev            (DEV_AUTH_BYPASS=true in .env.local)
 *   npm run test:e2e
 * Locally they use the installed Google Chrome; set E2E_BROWSER=chromium to use Playwright's own.
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  // One dev server and one database are shared by every test: run them one at a time.
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", trace: "retain-on-failure" },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        channel: process.env.E2E_BROWSER === "chromium" ? undefined : "chrome",
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
});
