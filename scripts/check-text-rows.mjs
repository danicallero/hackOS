// Squeezed-text check for apps/mobile (#1914): in a row, text beside a pill, a time, a value or a
// text button that keeps its width is left a few points at accessibility text sizes and breaks
// inside its words. `TitleLine` puts the trailing part under the text at those sizes.
// A title without `dynamicTypeRamp` breaks the same way: React Native grows it 3.6 times at AX5,
// where iOS grows a large title 1.8 times.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const root = new URL("../apps/mobile/", import.meta.url).pathname;
const allowed = {
  "components/invite-teammates-screen.tsx": "the short prefix of an email field, as in Mail",
  "components/markdown-text.tsx": "the bullet or number of a list item",
  "components/help-desk/availability-timeline.tsx": "the hour labels of a time axis",
};
const TEXT = /^(?:Text|AppText|\w*(?:Pill|Capsule))$/;
const WRAPPER = /^(?:View|Pressable|PressableFeedback|MenuView)$/;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (name.endsWith(".tsx") && !name.includes(".test.")) yield path;
  }
}

const opening = (node) => (ts.isJsxElement(node) ? node.openingElement : node);
const tag = (node) => opening(node).tagName.getText();
const isElement = (node) => ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node);

/** Only literal properties: a conditional layout already answers to the text size. */
function layout(node) {
  const style = opening(node).attributes.properties.find((p) => p.name?.getText() === "style");
  const found = {};
  (function visit(part) {
    if (ts.isConditionalExpression(part)) return;
    if (ts.isPropertyAssignment(part)) found[part.name.getText()] = part.initializer.getText();
    ts.forEachChild(part, visit);
  })(style ?? node.getSourceFile().endOfFileToken);
  return found;
}

function elements(node) {
  if (isElement(node)) return [node];
  if (ts.isJsxAttributes(node)) return [];
  const inside = [];
  // forEachChild stops at the first callback that returns a value.
  ts.forEachChild(node, (child) => {
    inside.push(...elements(child));
  });
  return inside;
}

const children = (node) => node.children.flatMap(elements);
const holdsText = (node) =>
  TEXT.test(tag(node)) || (ts.isJsxElement(node) && children(node).some(holdsText));

const grows = (node) => layout(node).flex === "1" && holdsText(node);
const keepsWidth = (node) => {
  const style = layout(node);
  if (style.flex || style.width || style.position) return false;
  if (style.flexShrink && style.flexShrink !== "0") return false;
  return TEXT.test(tag(node)) || (WRAPPER.test(tag(node)) && holdsText(node));
};

const TITLE = /\b(?:type\.(?:largeTitle|title[23]?)|PROFILE_NAME_SIZE)\b/;
const attribute = (node, name) =>
  node.attributes.properties.find((p) => p.name?.getText() === name);
const isUnscaledTitle = (node) =>
  (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
  /^(?:Animated\.)?Text$/.test(node.tagName.getText()) &&
  TITLE.test(attribute(node, "style")?.getText() ?? "") &&
  !attribute(node, "dynamicTypeRamp");
/** `TitleInput` holds the ramp: the field's types do not list it, so a plain one cannot. */
const isTitleField = (node) =>
  (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
  node.tagName.getText() === "TextInput" &&
  TITLE.test(attribute(node, "style")?.getText() ?? "");

const failures = [];
const titles = [];
const fields = [];
for (const dir of ["app", "components"]) {
  for (const path of walk(join(root, dir))) {
    const file = relative(root, path);
    if (file in allowed) continue;
    const source = ts.createSourceFile(
      path,
      readFileSync(path, "utf8"),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    const at = (node) =>
      `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
    (function visit(node) {
      if (isUnscaledTitle(node)) titles.push(at(node));
      if (isTitleField(node) && file !== "components/title-input.tsx") fields.push(at(node));
      if (ts.isJsxElement(node)) {
        const style = layout(node);
        if (style.flexDirection === '"row"' && !style.flexWrap) {
          const row = children(node);
          if (
            (row.some(grows) && row.some(keepsWidth)) ||
            row.filter((child) => TEXT.test(tag(child)) && keepsWidth(child)).length > 1
          )
            failures.push(at(node));
        }
      }
      ts.forEachChild(node, visit);
    })(source);
  }
}
if (failures.length) {
  console.error(
    `Text squeezed beside something that keeps its width in apps/mobile (#1914); use TitleLine (components/title-line.tsx), or justify the file in scripts/check-text-rows.mjs:\n${failures.join("\n")}`,
  );
}
if (titles.length) {
  console.error(
    `Titles without dynamicTypeRamp in apps/mobile (#1914); add the ramp of their text style ("largeTitle", "title1", "title2" or "title3"):\n${titles.join("\n")}`,
  );
}
if (fields.length) {
  console.error(
    `Title fields that are a plain TextInput in apps/mobile (#1914); use TitleInput (components/title-input.tsx):\n${fields.join("\n")}`,
  );
}
if (failures.length || titles.length || fields.length) process.exit(1);
console.log(
  "Mobile text rows: nothing keeps its width beside the text, and titles scale as iOS does.",
);
