import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

const VALUE_IMPORT = /^import (?!type\b)[^;]*?from "\.\/[^"]+\.js";/gm;

// Turbopack bundles these sources and does not resolve "./x.js" to "./x.ts". The index is only
// read by Node.
it("shared modules import each other's values in a way the web can bundle", () => {
  const src = new URL("./", import.meta.url);
  const sources = readdirSync(src).filter(
    (name) => name.endsWith(".ts") && !name.endsWith(".test.ts") && name !== "index.ts",
  );
  const broken = sources.flatMap((name) =>
    [...readFileSync(new URL(name, src), "utf8").matchAll(VALUE_IMPORT)].map(
      ([line]) => `${name}: ${line}`,
    ),
  );
  expect(broken).toEqual([]);
});
