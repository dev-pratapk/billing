import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end smoke tests. Needs a running app and a seeded owner:
 *   E2E_EMAIL / E2E_PASSWORD   owner login (defaults: owner@vgr.test / test-pass-123, see README "Local test owner")
 *   E2E_BASE_URL               default http://localhost:3000 (`pnpm dev`); use :8787 for `pnpm preview`
 *   PW_CHROMIUM_PATH           optional: use an already-installed Chromium instead of `playwright install`
 */
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  // The products list loads every product; with a long dev database one page can take 6-9 seconds.
  expect: { timeout: 15_000 },
  retries: 0,
  // One worker: the dev server compiles pages on first use, and parallel tests timed out under that load.
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "off",
    screenshot: "only-on-failure",
    launchOptions: { executablePath },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], launchOptions: { executablePath } } },
    { name: "mobile", use: { ...devices["Pixel 7"], launchOptions: { executablePath } } },
  ],
});
