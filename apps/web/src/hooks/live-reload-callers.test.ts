import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const root = join(__dirname, "..");
const sources = readdirSync(root, { recursive: true, encoding: "utf8" }).filter(
  (file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file),
);

/** The full text of each call, so a wrapper passed as the loader is checked too. */
function liveReloadCalls(source: string): string[] {
  return source
    .split("useLiveReload(")
    .slice(1)
    .map((rest) => {
      let depth = 1;
      let end = 0;
      while (depth > 0 && end < rest.length) {
        if (rest[end] === "(") depth += 1;
        if (rest[end] === ")") depth -= 1;
        end += 1;
      }
      return rest.slice(0, end);
    });
}

it("realtime reloads use refresh and return their loader's promise (H55)", () => {
  const offenders = sources.flatMap((file) =>
    liveReloadCalls(readFileSync(join(root, file), "utf8"))
      .filter((call) => /\breload\b(?!:)|\bvoid \w+\(/.test(call) && !call.includes("=> unknown"))
      .map(() => file),
  );
  expect(offenders).toEqual([]);
});

it("no route waits for a React view transition (H55)", () => {
  const offenders = sources.filter((file) =>
    /import\s*\{[^}]*\bViewTransition\b[^}]*\}\s*from\s*"react"/.test(
      readFileSync(join(root, file), "utf8"),
    ),
  );
  expect(offenders).toEqual([]);
});
