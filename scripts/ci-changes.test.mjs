import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import test from "node:test";
import { JOBS, jobsFor, outputs, SUITES } from "./ci-changes.mjs";

const root = join(import.meta.dirname, "..");
const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" })
  .split("\0")
  .filter((path) => path && existsSync(join(root, path)));

const IMAGES = ["api_image", "web_image", "render_image"];
/** One real path of each kind and the jobs it needs. */
const MATRIX = {
  "docs/testing/README.md": [],
  "docs/operations/observability.md": ["api"],
  "docs/product/user-stories.md": [],
  "README.md": [],
  "apps/web/README.md": [],
  ".claude/reflections/lessons.md": [],

  "apps/web/src/lib/nav.ts": ["web", "browser"],
  "apps/web/src/lib/nav.test.ts": ["web"],
  "apps/web/test/setup.ts": ["web"],
  "apps/web/public/locale-bootstrap.js": ["web", "browser", "web_image"],
  "apps/web/next.config.ts": ["web", "browser", "web_image"],
  "apps/web/Dockerfile": ["web", "browser", "web_image"],
  "e2e/browser/fixtures.ts": ["browser"],
  "scripts/ci-browser-summary.mjs": ["browser"],

  "apps/api/src/config.ts": ["api", "mobile"],
  "apps/api/test/helpers.ts": ["api"],
  "apps/api/db/migrations/0001_hackos_baseline.sql": ["api"],
  "apps/api/tsup.config.ts": ["api", "api_image"],
  "apps/api/Dockerfile": ["api", "api_image"],

  "apps/mobile/lib/tabs.ts": ["mobile"],
  "apps/mobile/theme/colors.ts": ["mobile", "web"],
  "e2e/mobile/detox.config.cjs": ["mobile"],
  "apps/render/src/cli-args.ts": [],
  "apps/render/Dockerfile": ["render_image"],
  "apps/web/public/icons/brand-mark.svg": ["web", "browser", "web_image", "render_image"],

  "packages/shared/src/events.ts": SUITES,
  "packages/shared/test/client-models.test.ts": [],
  "packages/shared/package.json": [...SUITES, ...IMAGES],
  "packages/shared/locales/gl/email.json": ["api"],
  "packages/shared/locales/gl/web.json": ["web", "browser"],
  "packages/shared/locales/gl/audit.json": ["web", "browser"],
  "packages/shared/locales/gl/mobile.json": ["mobile"],
  "packages/shared/locales/gl/ios-permissions.json": ["mobile"],
  "packages/shared/locales/gl/common.json": SUITES,
  "packages/typescript-config/base.json": [...SUITES, ...IMAGES],

  "pnpm-lock.yaml": [...SUITES, ...IMAGES],
  "package.json": [...SUITES, ...IMAGES],
  ".node-version": [...SUITES, ...IMAGES],
  ".dockerignore": IMAGES,
  "biome.json": [],
  "scripts/check-patterns.mjs": [],

  "deploy/docker-compose.yml": ["api"],
  "deploy/metrics/main.go": ["api", "api_image", "collector"],
  "docker-compose.yml": [],

  ".github/workflows/ci.yml": JOBS,
  ".github/actions/setup-node-pnpm/action.yml": JOBS,
  "scripts/ci-changes.mjs": JOBS,
  "scripts/ci-progress.sh": JOBS,
  ".github/workflows/build.yml": [],
};

for (const [path, jobs] of Object.entries(MATRIX))
  test(`${path} needs ${jobs.join(", ") || "only lint and typecheck"}`, () => {
    assert.ok(tracked.includes(path), `${path} is gone: use another file of its kind`);
    assert.deepEqual([...jobsFor(path)].sort(), [...jobs].sort());
  });

test("a path without a rule needs every job", () => {
  for (const path of ["apps/kiosk/src/main.ts", "scripts/new-helper.mjs", "Makefile"])
    assert.deepEqual(jobsFor(path), JOBS);
});

test("several paths add up, and an empty diff runs everything", () => {
  const none = { api: "false", web: "false", browser: "false", mobile: "false" };
  assert.deepEqual(outputs(["docs/testing/README.md"]), {
    ...none,
    collector: "false",
    images: "[]",
  });
  assert.deepEqual(
    outputs(["docs/testing/README.md", "apps/api/Dockerfile", "apps/mobile/lib/tabs.ts"]),
    {
      ...none,
      api: "true",
      mobile: "true",
      collector: "false",
      images: '["api"]',
    },
  );
  assert.deepEqual(outputs([]), {
    api: "true",
    web: "true",
    browser: "true",
    mobile: "true",
    collector: "true",
    images: '["api","web","render"]',
  });
});

/** The suites that load a source file. */
function suitesOf(path) {
  if (path.startsWith("apps/api/")) return ["api"];
  if (path.startsWith("apps/mobile/")) return ["mobile"];
  if (path.startsWith("e2e/browser/")) return ["browser"];
  if (/^apps\/web\/(test\/|src\/.+\.test\.)/.test(path)) return ["web"];
  if (path.startsWith("apps/web/")) return ["web", "browser"];
  if (/^packages\/shared\/src\/(?!.+\.test\.)/.test(path)) return SUITES;
  return [];
}

/** Reports that scripts run by hand write there; no suite reads them. */
const GENERATED = new Set([
  "docs/api/route-policy.md",
  "docs/operations/big-event-readiness-results.json",
  "docs/operations/realtime-load-results.json",
]);

/** A workspace, or a directory of the shared package: its translations have rules of their own. */
const areaOf = (path) =>
  path
    .split("/")
    .slice(0, path.startsWith("packages/shared/") ? 3 : 2)
    .join("/");
const files = new Set(tracked);
const directories = new Set();
for (const path of tracked)
  for (let up = dirname(path); up !== "." && !directories.has(up); up = dirname(up))
    directories.add(up);

/** The tracked files that a string in `from` names: a file, a directory or a template of either. */
function filesNamed(text, from) {
  // Relative to the file, to the workspace (where its tests run) or to the repository.
  for (const start of [dirname(from), from.split("/").slice(0, 2).join("/"), ""]) {
    const target = normalize(join(start, text)).replace(/\/$/, "");
    // Imports leave the extension out.
    const file = ["", ".ts", ".tsx", ".js", ".mjs"].map((end) => target + end);
    const found = file.find((path) => files.has(path));
    if (found) return [found];
    if (directories.has(target)) return tracked.filter((path) => path.startsWith(`${target}/`));
    const fixed = target.split("${")[0];
    if (fixed === target || !directories.has(dirname(`${fixed}x`))) continue;
    const pattern = target
      .split(/\$\{[^}]*\}/)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const matches = new RegExp(`^${pattern.join("[^/]*")}(/|$)`);
    return tracked.filter((path) => matches.test(path));
  }
  return [];
}

test("every file an image copies builds it, or is compiled by its suite", () => {
  const compiled = tracked.filter((path) => !/\.test\.tsx?$/.test(path));
  for (const [app, suite] of Object.entries({ api: "api", web: "browser", render: "lint" })) {
    const dockerfile = readFileSync(join(root, `apps/${app}/Dockerfile`), "utf8");
    const copied = [...dockerfile.matchAll(/^COPY (?!--)(.+) \S+$/gm)].flatMap((m) =>
      m[1].split(" "),
    );
    assert.ok(copied.includes("pnpm-lock.yaml"));
    // The images copy all of `packages/`, although each app reads a part of it.
    for (const source of copied.filter((path) => path !== "packages"))
      for (const path of compiled.filter((p) => p === source || p.startsWith(`${source}/`)))
        assert.ok(
          jobsFor(path).some((job) => job === suite || job === `${app}_image`) ||
            // `lint` always runs the tests of the render package.
            (suite === "lint" && /^apps\/render\/(src|test)\//.test(path)),
          `apps/${app}/Dockerfile copies ${path}`,
        );
  }
});

test("every file a suite reads outside its workspace runs that suite", () => {
  const missing = new Map();
  for (const from of tracked) {
    const suites = suitesOf(from);
    if (!suites.length || !/\.(ts|tsx|js|cjs|mjs)$/.test(from)) continue;
    const source = readFileSync(join(root, from), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|\s)\/\/.*$/gm, "$1");
    // `join(root, "apps", "api")` names the same directory as "apps/api".
    const joined = source.replace(/(["'])\s*,\s*\1/g, "/");
    const strings = [source, joined].flatMap((text) =>
      [...text.matchAll(/(["'`])((?:(?!\1)[^\n\\])+)\1/g)].map((match) => match[2]),
    );
    for (const string of new Set(strings)) {
      const text = string.replace(/^@hackos\/shared\//, "../../packages/shared/");
      if (!text.includes("/") || /^(\/|@|\w+:|[./]+$)|\s/.test(text)) continue;
      for (const path of filesNamed(text, from)) {
        if (areaOf(path) === areaOf(from) || GENERATED.has(path)) continue;
        // A browser spec lists the pages of a directory, and the unit tests beside them are not pages.
        if (from.startsWith("e2e/browser/") && /\.test\.tsx?$/.test(path)) continue;
        const skipped = suites.filter((suite) => !jobsFor(path).includes(suite));
        if (skipped.length) missing.set(path, `${path} is read by ${from} (${skipped.join(", ")})`);
      }
    }
  }
  assert.deepEqual([...missing.values()], [], "add a rule to scripts/ci-changes.mjs");
});
