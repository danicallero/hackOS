import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The zone of CI: a test that needs another one sets the event zone itself.
process.env.TZ = "UTC";

const browserTests = [
  "src/**/*.test.tsx",
  "src/lib/nav.test.ts",
  "src/lib/privacy-removal.test.ts",
  "src/lib/url-tab.test.ts",
  "src/lib/compress-image.test.ts",
];

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    // jsdom suites render whole pages; a 5 s ceiling flakes when CI or a dev box is busy.
    testTimeout: 20_000,
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          include: ["src/**/*.test.ts"],
          exclude: browserTests,
          setupFiles: ["./test/clock.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "browser",
          environment: "jsdom",
          include: browserTests,
          setupFiles: ["./test/clock.ts", "./test/setup.ts"],
        },
      },
    ],
  },
});
