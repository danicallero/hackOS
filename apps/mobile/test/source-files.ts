/// <reference types="node" />
/** The app's own sources as syntax trees, for the tests that check how code is written. */

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const ROOT = join(__dirname, "..");

export function parse(code: string) {
  return ts.createSourceFile("x.tsx", code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

function paths(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return paths(path);
    return /(?<!\.test)\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/** How many times each file breaks a rule; files that never do are left out. */
export function countIn(directories: string[], count: (tree: ts.SourceFile) => number) {
  const found: Record<string, number> = {};
  for (const path of directories.flatMap((directory) => paths(join(ROOT, directory)))) {
    const total = count(parse(readFileSync(path, "utf8")));
    if (total) found[relative(ROOT, path)] = total;
  }
  return found;
}
