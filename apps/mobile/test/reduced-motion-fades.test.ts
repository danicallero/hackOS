import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const root = join(__dirname, "..");
// #1944 rewrites the feedback of both.
const PENDING = new Set(["components/pressable-feedback.tsx", "components/ios-switch.tsx"]);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !entry.name.includes(".test.") ? [path] : [];
  });
}

/** What a `reduceMotion ? … : …` animates in its first branch, when Reanimated would skip it. */
function skippedFades(path: string) {
  const text = readFileSync(path, "utf8");
  if (!text.includes("react-native-reanimated")) return [];
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  (function visit(node: ts.Node) {
    if (
      ts.isConditionalExpression(node) &&
      /^reduce(d|Motion|dMotion)$/.test(node.condition.getText())
    ) {
      const reduced = node.whenTrue.getText();
      if (
        /\b(withTiming|withSequence|FadeIn|FadeOut)\b/.test(reduced) &&
        !reduced.includes("ReduceMotion.Never")
      )
        found.push(
          `${relative(root, path)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`,
        );
    }
    ts.forEachChild(node, visit);
  })(source);
  return found;
}

/** Reanimated skips every animation under Reduce Motion, the fade written for it included (H55). */
it("plays the fades written for Reduce Motion", () => {
  const files = ["app", "components", "lib"].flatMap((dir) => sources(join(root, dir)));
  expect(files.filter((path) => !PENDING.has(relative(root, path))).flatMap(skippedFades)).toEqual(
    [],
  );
});
