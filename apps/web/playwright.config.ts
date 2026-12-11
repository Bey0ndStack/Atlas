import { defineConfig, devices } from "@playwright/test";

/**
 * E2E against a running web dev server (npm run dev) with MAIL_TRANSPORT=outbox.
 *
 * Locally you start the API (in AI fixture mode) and the web app yourself; see docs/DEVELOPMENT.md.
 * With E2E_START_SERVERS=1 (used by CI), Playwright starts both and waits for their health endpoints before
 * any test runs, so readiness is checked rather than slept for. The API is started from its build output
 * (`npm run build -w @atlas/api` first); the web app runs as the dev server because the dev mailbox the
 * journeys read verification links from is disabled in production.
 */
const startServers = process.env.E2E_START_SERVERS === "1";

export default defineConfig({
  testDir: "tests/e2e",
  // Keep artifacts outside apps/web: writes inside the app trigger dev-server recompiles mid-test.
  outputDir: "../../test-results/e2e",
  timeout: 90_000,
  // The dev server compiles routes on first visit; allow for that in assertions.
  expect: { timeout: 15_000 },
  fullyParallel: false,
  // One worker: the scripted AI responses (ATLAS_AI_FIXTURES) are a single ordered queue in the API process.
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI
    ? [["list"], ["html", { outputFolder: "../../playwright-report", open: "never" }]]
    : [["list"]],
  use: {
    // The app follows the OS theme by default; the specs were written against the dark default.
    colorScheme: "dark",
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: startServers
    ? [
        {
          command: "npm run start -w @atlas/api",
          cwd: "../..",
          url: "http://localhost:4000/api/v1/health",
          timeout: 120_000,
          reuseExistingServer: false,
          stdout: "pipe",
          stderr: "pipe",
        },
        {
          command: "npm run dev -w @atlas/web",
          cwd: "../..",
          url: "http://localhost:3000/api/health",
          timeout: 180_000,
          reuseExistingServer: false,
          stdout: "pipe",
          stderr: "pipe",
        },
      ]
    : undefined,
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
