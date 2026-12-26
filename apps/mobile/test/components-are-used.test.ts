/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const mobile = join(__dirname, "..");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) && !name.includes(".test.") ? [path] : [];
  });
}

/** #1926: components nothing draws stay behind after a redesign, and people keep fixing them. */
it("draws every component it exports", () => {
  const sources = ["app", "components", "lib", "widgets"]
    .flatMap((dir) => files(join(mobile, dir)))
    .map((path) => readFileSync(path, "utf8"));
  const uses = new Map<string, number>();
  for (const [word] of sources.join("\n").matchAll(/\b[A-Z]\w+/g)) {
    uses.set(word, (uses.get(word) ?? 0) + 1);
  }
  const declared = new Map<string, number>();
  for (const source of sources) {
    for (const [, name] of source.matchAll(/^export (?:async )?function ([A-Z]\w+)/gm)) {
      declared.set(name as string, (declared.get(name as string) ?? 0) + 1);
    }
  }
  const unused = [...declared].filter(([name, times]) => (uses.get(name) ?? 0) <= times);
  expect(unused.map(([name]) => name)).toEqual([]);
});
