#!/usr/bin/env node
// Keeps the docs agents read true and small.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, normalize } from "node:path";
import { AI_TONE_RE } from "./ai-tone.mjs";

const MAX_BYTES = 80_000;
const unchecked = /^(apps\/api\/db\/|\.claude\/reflections\/)/;

const ignored = new Set([
  "node_modules",
  ".git",
  ".next",
  ".expo",
  "dist",
  "build",
  "test-results",
  "worktrees",
  "Pods",
  "android",
  "ios",
]);

function* walk(dir) {
  const entries = readdirSync(dir, { withFileTypes: true });
  const isPackage = entries.some((entry) => entry.name === "package.json");
  for (const entry of entries) {
    // A test coverage report sits next to package.json; elsewhere "coverage" is a page.
    if (isPackage && entry.name === "coverage") continue;
    const path = dir === "." ? entry.name : `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (!ignored.has(entry.name)) yield* walk(path);
    } else if (entry.isFile()) yield path;
  }
}

const tracked = [...walk(".")];
const names = new Set(tracked.map((file) => basename(file)));
const css = tracked
  .filter((file) => file.startsWith("apps/web/") && /\.(css|tsx?)$/.test(file))
  .map((file) => readFileSync(file, "utf8"))
  .join("\n");

const withoutCode = (text) => text.replace(/^```[\s\S]*?^```/gm, "");

/** The anchors GitHub gives to the headings of a document. */
const anchorsOf = new Map();
function anchors(file) {
  if (!anchorsOf.has(file)) {
    const slugs = new Set();
    for (const [, heading] of withoutCode(readFileSync(file, "utf8")).matchAll(/^#{1,6} (.*)$/gm)) {
      const slug = heading
        .replace(/\[([^[\]]*)\]\([^()]*\)/g, "$1")
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{N}_ -]/gu, "")
        .replaceAll(" ", "-");
      let unique = slug;
      for (let n = 1; slugs.has(unique); n++) unique = `${slug}-${n}`;
      slugs.add(unique);
    }
    anchorsOf.set(file, slugs);
  }
  return anchorsOf.get(file);
}

const failures = [];

/** docs/product is read-only, and licences and legal texts keep their own wording. */
const OWN_WORDING = /(?:^docs\/product\/)|LICENSE|OFL/;
/** The PDF titles use the dash as a separator. */
const API_TEXT = /^apps\/api\/src\/(?!modules\/certificates\/admission-letter).*\.ts$/;
function checkTone(file, text) {
  text.split("\n").forEach((line, index) => {
    if (AI_TONE_RE.test(line.replace(/`[^`]*`|"[^"]{1,3}"/g, "")))
      failures.push(`${file}:${index + 1}: sounds generated: ${line.trim()}`);
  });
}
for (const file of tracked) {
  if (OWN_WORDING.test(file)) continue;
  if (file.endsWith(".md")) checkTone(file, withoutCode(readFileSync(file, "utf8")));
  else if (API_TEXT.test(file)) checkTone(file, readFileSync(file, "utf8"));
}
for (const file of tracked.filter((f) => f.endsWith(".md") && !unchecked.test(f))) {
  const text = readFileSync(file, "utf8");
  if (statSync(file).size > MAX_BYTES) {
    failures.push(`${file}: over ${MAX_BYTES / 1000} kB, split it`);
  }
  const prose = withoutCode(text);
  // A merge that keeps both versions of a section leaves its heading twice.
  const sections = [...prose.matchAll(/^## (.*)$/gm)].map(([, heading]) => heading.trim());
  for (const heading of new Set(sections.filter((name, at) => sections.indexOf(name) !== at))) {
    failures.push(`${file}: section "${heading}" is repeated`);
  }
  for (const [, target, anchor] of prose.matchAll(/\]\(([^)#\s]*)(?:#([^)\s]*))?\)/g)) {
    if (/^[a-z]+:/.test(target)) continue;
    const path = target ? normalize(join(dirname(file), target)) : file;
    if (!existsSync(path)) {
      failures.push(`${file}: broken link ${target}`);
    } else if (anchor && path.endsWith(".md") && !anchors(path).has(anchor)) {
      failures.push(`${file}: ${target}#${anchor} names no heading`);
    }
  }
  if (!/^docs\/(design|DESIGN|ui-standard)/.test(file)) continue;
  for (const [, token] of prose.matchAll(/`([^`\n]+)`/g)) {
    if (/^[\w./()[\]-]+\.(tsx?|css|mjs)$/.test(token) && !names.has(basename(token))) {
      failures.push(`${file}: names missing file ${token}`);
    }
    if (/^--[a-z][a-z0-9-]*$/.test(token) && !css.includes(token)) {
      failures.push(`${file}: names missing CSS token ${token}`);
    }
  }
}

// Every table and view has a row in the database page, and no row outlives its table.
const databasePage = "docs/api/database-schema.md";
const schemaFile = "apps/api/db/schema.dbml";
const inSchema = new Set(
  [...readFileSync(schemaFile, "utf8").matchAll(/^Table "?(\w+)"?/gm)].map(([, name]) => name),
);
const documented = new Set(
  [...readFileSync(databasePage, "utf8").matchAll(/^\| `([a-z_0-9]+)` \|/gm)].map(
    ([, name]) => name,
  ),
);
if (inSchema.size === 0) failures.push(`${schemaFile}: no tables found`);
for (const name of inSchema) {
  if (!documented.has(name)) failures.push(`${databasePage}: add a row for ${name}`);
}
for (const name of documented) {
  if (!inSchema.has(name)) failures.push(`${databasePage}: ${name} is not in ${schemaFile}`);
}

if (failures.length) {
  console.error(`check-docs:\n${failures.join("\n")}`);
  process.exit(1);
}
console.log("check-docs: clean.");
