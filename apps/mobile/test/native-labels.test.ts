import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

const MODULES = join(__dirname, "../modules");
const sources = globSync("*/ios/**/*.swift", { cwd: MODULES }).map((file) => ({
  file,
  source: readFileSync(join(MODULES, file), "utf8"),
}));

describe("labels drawn by our own iOS modules (H55, #1930)", () => {
  const labels = sources.flatMap(({ file, source }) =>
    [...source.matchAll(/\b(\w+)\s*(?::\s*UILabel\s*)?=\s*UILabel\(/g)].map(([, name]) => ({
      file,
      name,
      source,
    })),
  );

  it("finds the date of the schedule", () => {
    expect(labels.map(({ name }) => name)).toContain("titleLabel");
  });

  it.each(labels)("$file lets $name wrap", ({ name, source }) => {
    expect(new RegExp(`\\b${name}\\.numberOfLines = 0\\b`).test(source)).toBe(true);
  });

  it.each(labels)("$file follows a text size changed while the app is open", ({ source }) => {
    expect(/preferredContentSizeCategory|UIFontMetrics/.test(source)).toBe(true);
  });
});
