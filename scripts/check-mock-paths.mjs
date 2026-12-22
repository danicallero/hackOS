import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ALIAS_ROOTS = { "apps/api": null, "apps/web": "src", "apps/mobile": "" };
const SKIPPED_DIRECTORIES = new Set(["node_modules", "dist", ".next", ".expo", "ios", "android"]);
const MOCK_CALL =
  /\b(?:vi|jest)\s*\.\s*(?:mock|doMock|unmock|importActual|importMock|requireActual|requireMock)\s*(?:<[^(]*>)?\(\s*(?:import\(\s*)?["'`]([^"'`]+)["'`]/g;
const SUFFIXES = [
  "",
  ".ts",
  ".tsx",
  ".ios.ts",
  ".ios.tsx",
  ".native.ts",
  "/index.ts",
  "/index.tsx",
];

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return SKIPPED_DIRECTORIES.has(entry.name) ? [] : sourceFiles(path);
    return /\.[jt]sx?$/.test(entry.name) ? [path] : [];
  });
}

const isFile = (path) => existsSync(path) && statSync(path).isFile();

const missing = [];
for (const [app, aliasRoot] of Object.entries(ALIAS_ROOTS)) {
  for (const file of sourceFiles(join(ROOT, app))) {
    for (const [, specifier] of readFileSync(file, "utf8").matchAll(MOCK_CALL)) {
      let base;
      if (specifier.startsWith(".")) base = resolve(dirname(file), specifier);
      else if (aliasRoot !== null && specifier.startsWith("@/"))
        base = join(ROOT, app, aliasRoot, specifier.slice(2));
      else continue;
      const stem = base.replace(/\.js$/, "");
      if (![base, ...SUFFIXES.map((suffix) => stem + suffix)].some(isFile))
        missing.push(`${relative(ROOT, file)}: mocks ${specifier}, which does not exist`);
    }
  }
}
if (missing.length > 0) {
  console.error(missing.join("\n"));
  process.exit(1);
}
console.log("Mock paths: every mocked file exists.");
