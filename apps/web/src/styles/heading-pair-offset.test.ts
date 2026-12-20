import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

// H72: the title count's digits centre on the title's lowercase band.
it("shifts the title chip by the x-height centre minus the digit centre", () => {
  const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");
  const rule = css.match(/\.heading-pair-count\s*\{([^}]*)\}/)?.[1];
  expect(rule).toContain(
    "translate: 0 calc(0.3635 * 0.75rem - 0.253 * var(--font-size-page-title))",
  );
});
