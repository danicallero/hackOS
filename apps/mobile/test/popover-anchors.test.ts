import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..");
const app = globSync("{app,components,lib,theme}/**/*.{ts,tsx}", { cwd: ROOT }).filter(
  (file) => !file.includes(".test."),
);
const using = (pattern: RegExp) =>
  app.filter((file) => pattern.test(readFileSync(join(ROOT, file), "utf8"))).sort();

// #1997: iPad points a popover at the control that opened it, so both go through one anchor.
it("opens action sheets and share sheets only where the anchor is asked for", () => {
  expect(using(/\bActionSheetIOS\b/)).toEqual(["lib/alert.ts"]);
  expect(using(/\bshareAsync\(|\bShare\.share\(/)).toEqual(["lib/popover-anchor.ts"]);
});
