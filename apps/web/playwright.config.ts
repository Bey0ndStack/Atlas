import { defineConfig, devices } from "@playwright/test";

/** E2E against a running dev server (npm run dev) with MAIL_TRANSPORT=outbox. */
export default defineConfig({
  testDir: "tests/e2e",
  // Keep artifacts outside apps/web: writes inside the app trigger dev-server recompiles mid-test.
  outputDir: "../../test-results/e2e",
  timeout: 90_000,
  // The dev server compiles routes on first visit; allow for that in assertions.
  expect: { timeout: 15_000 },
  fullyParallel: false,
  reporter: [["list"]],
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", trace: "retain-on-failure" },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // Optional: use an installed Chrome instead of a Playwright-downloaded browser.
        launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
      },
    },
  ],
});
