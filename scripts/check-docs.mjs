#!/usr/bin/env node
// Keeps the docs agents read true and small: links resolve, the files and CSS
// tokens they name exist, and no file outgrows one comfortable read.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, normalize } from "node:path";

const MAX_BYTES = 80_000;
const unchecked = /^(plan\/|apps\/api\/db\/|\.claude\/reflections\/)/;

const tracked = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], {
  encoding: "utf8",
})
  .split("\n")
  .filter((file) => file && existsSync(file));
const names = new Set(tracked.map((file) => basename(file)));
const css = tracked
  .filter((file) => file.startsWith("apps/web/") && /\.(css|tsx?)$/.test(file))
  .map((file) => readFileSync(file, "utf8"))
  .join("\n");

const failures = [];
for (const file of tracked.filter((f) => f.endsWith(".md") && !unchecked.test(f))) {
  const text = readFileSync(file, "utf8");
  if (statSync(file).size > MAX_BYTES) {
    failures.push(`${file}: over ${MAX_BYTES / 1000} kB, split it`);
  }
  const prose = text.replace(/^```[\s\S]*?^```/gm, "");
  for (const [, target] of prose.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
    if (/^[a-z]+:/.test(target)) continue;
    if (!existsSync(normalize(join(dirname(file), target)))) {
      failures.push(`${file}: broken link ${target}`);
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

if (failures.length) {
  console.error(`check-docs:\n${failures.join("\n")}`);
  process.exit(1);
}
console.log("check-docs: clean.");
