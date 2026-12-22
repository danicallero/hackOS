/// <reference types="node" />
/**
 * A screen read that fails must say so and offer a retry (`lib/use-read.ts` or an error state with
 * `RequestFeedback`), never leave its content missing.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(__dirname, "..");
const SILENT =
  /\.catch\(\s*\(\w*\)\s*=>\s*(\{\s*\}|null\b|undefined\b|set\w+\((null|\[\]|false)\))|\.catch\(\s*\(\)\s*=>\s*\{\s*(if \([^)]*\)\s*)?set\w+\((null|\[\]|false)\)/g;

/** Writes and device probes whose failure surfaces elsewhere or changes nothing on screen. */
const ALLOWED: Record<string, number> = {
  "components/coach-mark.tsx": 1,
  "components/delete-account-screen.tsx": 1,
  "components/onboarding-journey-screen.tsx": 2,
  "components/project-detail-screen.tsx": 1,
  "components/reveal-overlay.tsx": 1,
  "components/activity-scanner-screen.tsx": 1,
};

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !entry.name.includes(".test.") ? [path] : [];
  });
}

it("no screen swallows a failed read", () => {
  const found: Record<string, number> = {};
  for (const path of [...sources(join(ROOT, "app")), ...sources(join(ROOT, "components"))]) {
    const count = readFileSync(path, "utf8").match(SILENT)?.length ?? 0;
    if (count) found[relative(ROOT, path)] = count;
  }
  expect(found).toEqual(ALLOWED);
});
