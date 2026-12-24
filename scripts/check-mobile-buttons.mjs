// One text button in apps/mobile (H55): a filled or tinted button with a label is `ActionButton`
// (components/native-ui.tsx), so its height, shape, colors and busy state never drift again.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const root = new URL("../apps/mobile/", import.meta.url).pathname;
const SWIPE = "a swipe action, as tall as its row";
const TILE = "a tile, its icon over its label";
const allowed = {
  "components/step-navigation-row.tsx": "the onboarding dock, one piece with its back circle",
  "components/person-operations-screen.tsx": SWIPE,
  "components/presence-management.tsx": SWIPE,
  "components/scanner-transaction-status.tsx": SWIPE,
  "components/stand-detail-screen.tsx": SWIPE,
  "components/activity-actions.tsx": TILE,
  "components/project-ui.tsx": TILE,
  "components/help-desk/request-screen.tsx": TILE,
};
const PRESSABLE = /^(Animated)?Pressable(Feedback)?$/;
const FILL =
  /backgroundColor:[^,}]*\bcolors\.(primaryAction|quietAction|accent|onBackdrop|onBackdropCard|destructive|destructiveFill|label)\b/;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (name.endsWith(".tsx") && !name.includes(".test.")) yield path;
  }
}

function filledButtons(file) {
  const text = readFileSync(file, "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lines = [];
  function visit(node) {
    if (ts.isJsxElement(node) && PRESSABLE.test(node.openingElement.tagName.getText(source))) {
      const style = node.openingElement.attributes.properties.find(
        (attribute) => attribute.name?.getText(source) === "style",
      );
      const label = node.children.some((child) => /<(App)?Text\b/.test(child.getText(source)));
      const choice = /accessibilityRole="(radio|tab|checkbox)"/.test(
        node.openingElement.getText(source),
      );
      if (style && label && !choice && FILL.test(style.getText(source)))
        lines.push(source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return lines;
}

const failures = [];
const used = new Set();
for (const dir of ["app", "components"]) {
  for (const file of walk(join(root, dir))) {
    const name = relative(root, file);
    const lines = filledButtons(file);
    if (lines.length) used.add(name);
    if (!(name in allowed)) failures.push(...lines.map((line) => `${name}:${line}`));
  }
}
if (failures.length) {
  console.error(
    `Filled button drawn by hand in apps/mobile; use ActionButton from components/native-ui.tsx:\n${failures.join("\n")}`,
  );
  process.exit(1);
}
const stale = Object.keys(allowed).filter((name) => !used.has(name));
if (stale.length) {
  console.error(
    `No filled button left in these files; remove them from scripts/check-mobile-buttons.mjs:\n${stale.join("\n")}`,
  );
  process.exit(1);
}
console.log("Mobile buttons: every filled button is ActionButton.");
