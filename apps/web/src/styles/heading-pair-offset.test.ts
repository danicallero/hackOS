import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";

const src = resolve(process.cwd(), "src");
const css = readFileSync(join(src, "app/globals.css"), "utf8");

// H72: the digits of a title's count centre on the title's lowercase letters.
it("moves every count beside a title by the x-height centre minus the digit centre", () => {
  const rule = css.match(/\.heading-pair > \[data-slot="count-chip"\]\s*\{([^}]*)\}/)?.[1];
  expect(rule).toContain(
    "translate: 0 calc(0.3635 * var(--font-size-small) - var(--title-x-centre))",
  );
});

it("knows the x-height of every title style a pair uses", () => {
  const used = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx"))
    .flatMap((file) =>
      [
        ...readFileSync(join(src, file), "utf8").matchAll(/"([^"]*\bheading-pair\b[^"]*)"/g),
      ].flatMap(([, classes = ""]) => classes.match(/type-[\w-]+/g) ?? []),
    );
  const missing = [...new Set(used)].filter((type) => !css.includes(`.heading-pair.${type} {`));
  expect(used.length).toBeGreaterThan(0);
  expect(missing).toEqual([]);
});
