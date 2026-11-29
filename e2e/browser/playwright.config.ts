import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

const configDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(configDirectory, "../..");

// CI keeps the fixed port. Locally every checkout derives its own port from its
// path, so `reuseExistingServer` can only attach to a server started from this
// worktree and never to another worktree's Next dev server (#1487).
function defaultPort(): number {
  if (process.env.CI) return 3101;
  const hash = createHash("sha256").update(repositoryRoot).digest().readUInt16BE(0);
  return 4100 + (hash % 2000);
}

const port = Number(process.env.E2E_WEB_PORT ?? defaultPort());
const baseURL = process.env.E2E_WEB_URL ?? `http://localhost:${port}`;

// These checks stub the API and exercise application state or translated copy.
// The degree conflict spec sets both narrow and wide viewports itself.
const chromiumOnly = [
  "**/application-decisions.spec.ts",
  "**/application-review-stability.spec.ts",
  "**/degree-deletion.spec.ts",
];

export default defineConfig({
  testDir: ".",
  outputDir: resolve(repositoryRoot, "artifacts/playwright"),
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? Number(process.env.E2E_WORKERS ?? 3) : undefined,
  reporter: process.env.CI
    ? [
        [resolve(configDirectory, "progress-reporter.ts")],
        ["github"],
        ["json", { outputFile: resolve(repositoryRoot, "artifacts/browser-results.json") }],
      ]
    : "list",
  use: {
    baseURL,
    locale: "es-ES",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  webServer: process.env.E2E_WEB_URL
    ? undefined
    : {
        command: `pnpm --filter @hackos/web exec next dev -p ${port}`,
        cwd: repositoryRoot,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", testIgnore: chromiumOnly, use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", testIgnore: chromiumOnly, use: { ...devices["Desktop Safari"] } },
    { name: "mobile-chromium", testIgnore: chromiumOnly, use: { ...devices["Pixel 7"] } },
  ],
});
