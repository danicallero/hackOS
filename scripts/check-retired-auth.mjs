import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const repoRoot = resolve(process.argv[2] ?? resolve(import.meta.dirname, ".."));
const runtimeRoots = ["apps/api/src", "apps/api/scripts", "apps/web/src", "apps/mobile"].map(
  (path) => resolve(repoRoot, path),
);
const forbidden = [
  "manual_attendee_roles",
  "capability_grant_quarantine",
  "legacy:event-access",
  "/api/permission-groups",
  "/api/permission-group-templates",
];
// H8: an admin can rename default roles, so code finds them by `seed_key` / `seedKey`.
const roleNames =
  "Participant|Hacker|Mentor|Sponsor|Organizer|Volunteer|Day Staff|Event Director|Judging Coordinator|Judging Team|Applications Lead|Applications Team|Logistics Team|Operations Team|Hacker Experience|Sponsors Team";
const roleByName = new RegExp(
  `(?:\\bname|role(?:_?name)?)(?:\\)|\\.toL\\w+\\(\\))*\\s*(?:[!=]==?|=|<>|(?:NOT\\s+)?IN\\b|I?LIKE\\b)\\s*\\(?\\s*["'\`](?:${roleNames})["'\`]`,
  "i",
);
const sourceExtensions = new Set([".js", ".jsx", ".mjs", ".ts", ".tsx"]);
const violations = [];

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (entry === "assets" || entry === "node_modules" || entry === "test") continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      walk(path);
      continue;
    }
    if (!sourceExtensions.has(path.slice(path.lastIndexOf(".")))) continue;
    const contents = readFileSync(path, "utf8");
    // Tests and the design system's sample people make their own roles.
    const byName = /design-system|\.test\./.test(path) ? null : contents.match(roleByName);
    if (byName) {
      violations.push(
        `${relative(repoRoot, path)} finds a default role by name, use its seed key: ${byName[0]}`,
      );
    }
    for (const token of forbidden) {
      if (contents.includes(token)) {
        violations.push(
          `${relative(repoRoot, path)} contains retired authorization token ${token}`,
        );
      }
    }
  }
}

for (const root of runtimeRoots) if (existsSync(root)) walk(root);

// #1005: source/tests/locales are current runtime vocabulary, unlike immutable SQL history.
const projectRoots = [
  "apps/api/src",
  "apps/api/scripts",
  "apps/api/test",
  "apps/web/src",
  "apps/mobile",
  "packages/shared",
  "scripts",
];
const projectTokens =
  /devpost|project[ /_-]+import|imported (?:project|participant|email)|apiError_project_locked|import operators|teamDetailLinkHint|projects:import|PROJECTS_IMPORT|\/api\/projects\/imports|projectReconciliation|projectPossibleTeamSize|projectResolveIdentities|projectIdentityReview|projectParticipantsDiffer|projectUseInternal|projectLinkConsequences|provideBothCsvExports|importDeniedDesc|resolveImports/gi;
// H54: removing or anonymizing an account deletes its row, so `account_state` alone says whether it
// is live. Migration 1045 dropped the column.
const migrationTests = new Set([
  "apps/api/test/edition-settings-migration.test.ts",
  "apps/api/test/migrations.test.ts",
  "apps/api/test/retired-schema-migration.test.ts",
  "apps/api/test/rooms-one-row-migration.test.ts",
]);
const retiredColumns = /\banonymized_?at\b/gi;
// H45: migration 1045 dropped `event_config`. The audit log keeps it as an entity type, which is not
// SQL.
const retiredSettings =
  /\b(?:FROM|JOIN|INTO|UPDATE|TABLE|NULL::)\s*(?:public\.)?event_config\b|\bsettings_snapshot\b/gi;
// H29, H35, H46: migration 1038 moved them to `rooms`.
const retiredRoomTables = /\broom_(?:queue_state|enterprises|queue_groups)\b/g;
const projectExtensions = new Set([...sourceExtensions, ".json", ".swift", ".kt"]);
function checkProjectFile(path) {
  const file = relative(repoRoot, path);
  const contents = readFileSync(path, "utf8");
  const matches = [...new Set(contents.match(projectTokens) ?? [])];
  for (const token of matches) violations.push(`${file} contains retired project token ${token}`);
  if (migrationTests.has(file)) return;
  for (const column of new Set(contents.match(retiredColumns) ?? []))
    violations.push(`${file} names the retired column ${column}, use account_state (H54)`);
  for (const use of new Set(contents.match(retiredSettings) ?? []))
    violations.push(`${file} uses retired event settings (${use}), use lib/event-info.ts (H45)`);
  for (const table of new Set(contents.match(retiredRoomTables) ?? []))
    violations.push(`${file} names the retired table ${table}, use the columns of rooms (H29)`);
}
function walkProjects(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    if (
      [
        "node_modules",
        "dist",
        ".next",
        ".expo",
        "build",
        "assets",
        "coverage",
        "Pods",
        ".git",
      ].includes(entry)
    )
      continue;
    const path = join(dir, entry);
    const file = relative(repoRoot, path);
    // These files define and exercise the guard's forbidden vocabulary.
    if (["scripts/check-retired-auth.mjs", "scripts/check-retired-auth.test.mjs"].includes(file))
      continue;
    if (statSync(path).isDirectory()) walkProjects(path);
    else if (projectExtensions.has(path.slice(path.lastIndexOf(".")))) checkProjectFile(path);
  }
}
for (const root of projectRoots) walkProjects(resolve(repoRoot, root));

if (violations.length > 0) {
  console.error(violations.join("\n"));
  process.exitCode = 1;
} else {
  console.log("retired authorization guard: clean");
}
