#!/usr/bin/env node
// Which jobs of .github/workflows/ci.yml a pull request needs, from the paths it changes.
// Usage: git diff --name-only --no-renames <base>...HEAD | node scripts/ci-changes.mjs
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const SUITES = ["api", "web", "browser", "mobile"];
const IMAGES = ["api_image", "web_image", "render_image"];
export const JOBS = [...SUITES, ...IMAGES, "collector"];

// The first rule that matches decides. A path without a rule needs every job, so a new directory
// can never skip one by accident. `lint` and `typecheck` have no rules: they always run.
// ci-changes.test.mjs fails when a suite reads a file whose rule leaves that suite out.
const RULES = [
  [/^\.github\/(workflows\/ci\.yml$|actions\/)|^scripts\/ci-(changes|gate|progress)\./, JOBS],
  [
    /^(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|\.node-version)$|^patches\//,
    [...SUITES, ...IMAGES],
  ],
  [/^\.dockerignore$/, IMAGES],

  // `lint` runs the tests of the shared and render packages.
  [/^packages\/shared\/test\/|^apps\/render\/(src|test)\//, []],
  [/^packages\/shared\/locales\/\w+\/email\.json$/, ["api"]],
  [/^packages\/shared\/locales\/\w+\/(audit|web)\.json$/, ["web", "browser"]],
  [/^packages\/shared\/locales\/\w+\/(ios-permissions|mobile)\.json$/, ["mobile"]],
  [/^packages\/shared\/(assets|locales|src)\//, SUITES],
  [/^packages\//, [...SUITES, ...IMAGES]],

  [/^apps\/\w+\/(CLAUDE|README)\.md$/, []],

  [/^apps\/render\//, ["render_image"]],

  // The images copy these directories whole and the suites already compile them, so only the
  // files beside them (Dockerfile, package.json, build configuration) can break an image alone.
  // A mobile test looks in the API's source for whatever opens each screen.
  [/^apps\/api\/src\//, ["api", "mobile"]],
  [/^apps\/api\/(assets|db|scripts|test)\//, ["api"]],
  [/^apps\/api\//, ["api", "api_image"]],

  // The render image copies these brand files of the web app (#1420).
  [
    /^apps\/web\/public\/(fonts\/hackudc-2027\/|icons\/brand-mark\.svg$|errors\/emilia-404\.png$)/,
    ["web", "browser", "web_image", "render_image"],
  ],
  // The mobile app bundles the badges.
  [/^apps\/web\/public\/wallet-badges\//, ["web", "browser", "mobile", "web_image"]],
  [/^apps\/web\/(test\/|vitest\.config\.ts$|src\/.+\.test\.tsx?$)/, ["web"]],
  [/^apps\/web\/(scripts|src)\//, ["web", "browser"]],
  [/^apps\/web\//, ["web", "browser", "web_image"]],

  // A web test compares its winner colours with these.
  [/^apps\/mobile\/theme\/colors\.ts$/, ["mobile", "web"]],
  [/^(apps|e2e)\/mobile\//, ["mobile"]],
  [/^e2e\/browser\/|^scripts\/ci-browser-summary\.mjs$/, ["browser"]],

  // API tests read the compose file, the alert rules, the backup script and their document.
  [/^deploy\/metrics\//, ["api", "api_image", "collector"]],
  [/^deploy\/|^docs\/operations\/observability\.md$/, ["api"]],

  // Only `lint` reads the rest.
  [/^(docs|infra|\.claude|\.github)\/|\.md$/, []],
  [/^scripts\/((check|generate|read)-|mobile-token-baseline\.json$)/, []],
  [/^(biome\.json|docker-compose\.yml)$/, []],
];

export function jobsFor(path) {
  return RULES.find(([pattern]) => pattern.test(path))?.[1] ?? JOBS;
}

/** The outputs of the `changes` job. No path at all means the diff is wrong: run everything. */
export function outputs(paths) {
  const needed = new Set(paths.length ? paths.flatMap(jobsFor) : JOBS);
  const images = ["api", "web", "render"].filter((image) => needed.has(`${image}_image`));
  return {
    ...Object.fromEntries([...SUITES, "collector"].map((job) => [job, String(needed.has(job))])),
    images: JSON.stringify(images),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const paths = readFileSync(0, "utf8").split("\n").filter(Boolean);
  for (const [name, value] of Object.entries(outputs(paths))) console.log(`${name}=${value}`);
}
