import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

const configDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(configDirectory, "../..");

// A local port per checkout stops `reuseExistingServer` from attaching to another worktree's
// server (#1487).
function defaultPort(): number {
  if (process.env.CI) return 3101;
  const hash = createHash("sha256").update(repositoryRoot).digest().readUInt16BE(0);
  return 4100 + (hash % 2000);
}

// Recording every test and deleting it on success took a quarter of the suite's time. CI repeats a
// failed test once, so that repeat is the one recorded; a local run has no retry.
const recording = process.env.CI ? "on-first-retry" : "retain-on-failure";

const port = Number(process.env.E2E_WEB_PORT ?? defaultPort());
const baseURL = process.env.E2E_WEB_URL ?? `http://localhost:${port}`;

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
    trace: recording,
    screenshot: "only-on-failure",
    video: recording,
  },
  webServer: process.env.E2E_WEB_URL
    ? undefined
    : {
        command: `pnpm --filter @hackos/web exec next dev -p ${port}`,
        cwd: repositoryRoot,
        env: { WEB_DEV_DISK_CACHE: "off" },
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", testIgnore: chromiumOnly, use: { ...devices["Desktop Firefox"] } },
    {
      name: "webkit",
      testIgnore: chromiumOnly,
      // Each click takes about a second in the nightly's Linux build, so long flows pass 30 s.
      timeout: 60_000,
      use: { ...devices["Desktop Safari"] },
    },
    { name: "mobile-chromium", testIgnore: chromiumOnly, use: { ...devices["Pixel 7"] } },
  ],
});
