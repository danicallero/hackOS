#!/usr/bin/env node
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const STORIES_FILE = "docs/product/user-stories.md";
const ROOTS = ["apps", "packages", "docs"];
const SKIP_DIRS = new Set([
  ".expo",
  ".next",
  ".turbo",
  "build",
  "dist",
  "migration-history",
  "node_modules",
]);

const plan = readFileSync(STORIES_FILE, "utf8");
const storyNumbers = [...plan.matchAll(/^\*\*H(\d+)\./gm)].map((match) => Number(match[1]));
if (storyNumbers.length === 0) {
  console.error(`No story headings found in ${STORIES_FILE}`);
  process.exit(1);
}
const latestStory = Math.max(...storyNumbers);
const failures = [];

function walk(dir) {
  // H55: CNG output includes third-party Pods/Gradle sources, not project stories.
  if (dir === "apps/mobile/ios" || dir === "apps/mobile/android") return;
  const entries = readdirSync(dir, { withFileTypes: true });
  const isPackage = entries.some((entry) => entry.name === "package.json");
  for (const entry of entries) {
    // A test coverage report sits next to package.json; elsewhere "coverage" is a page.
    if (isPackage && entry.name === "coverage") continue;
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(join(dir, entry.name));
      continue;
    }
    if (!entry.isFile()) continue;

    const file = join(dir, entry.name);
    const bytes = readFileSync(file);
    if (bytes.includes(0)) continue;

    const contents = bytes.toString("utf8");
    const storyId = /\bH(\d+)\b/g;
    for (const match of contents.matchAll(storyId)) {
      const number = Number(match[1]);
      if (number <= latestStory) continue;
      const line = contents.slice(0, match.index).split("\n").length;
      failures.push(
        `${relative(".", file)}:${line}: H${number} exceeds the latest story H${latestStory}; use the issue number with #`,
      );
    }
  }
}

for (const root of ROOTS) walk(root);

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log(`Story references are at or below H${latestStory}.`);
