import ts from "typescript";
import { countIn, parse } from "./source-files";

const PADS = /\bpadding(Horizontal|Left)?:(?!\s*0\b)/;
/** Fixed shapes, which center what they hold. */
const FIXED = /\bwidth:\s*\d+/;

function attribute(node: ts.JsxOpeningLikeElement, name: string) {
  return node.attributes.properties.find(
    (property): property is ts.JsxAttribute =>
      ts.isJsxAttribute(property) && property.name.getText() === name,
  );
}

/** The text of a style written in place or as a constant of the same file. */
function styleText(tree: ts.SourceFile, node: ts.JsxOpeningLikeElement) {
  const value = attribute(node, "style")?.initializer;
  if (!value || !ts.isJsxExpression(value) || !value.expression) return "";
  if (!ts.isIdentifier(value.expression)) return value.expression.getText();
  const name = value.expression.text;
  let text = "";
  const visit = (child: ts.Node) => {
    if (ts.isVariableDeclaration(child) && child.name.getText() === name) text = child.getText();
    ts.forEachChild(child, visit);
  };
  visit(tree);
  return text;
}

function tightRows(tree: ts.SourceFile) {
  let total = 0;
  const visit = (node: ts.Node) => {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText() === "PressableFeedback" &&
      /"row"/.test(attribute(node, "feedback")?.getText() ?? "") &&
      !attribute(node, "flush")
    ) {
      const style = styleText(tree, node);
      if (!PADS.test(style) && !FIXED.test(style)) total += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

it("a row's highlight never ends on what the row holds: it pads it or is flush (H55)", () => {
  expect(countIn(["app", "components"], tightRows)).toEqual({});
});

it.each([
  ['<PressableFeedback feedback="row" style={{ paddingVertical: 8 }} />', 1],
  ['<PressableFeedback feedback="row" style={{ paddingHorizontal: 0 }} />', 1],
  ['<PressableFeedback feedback={onPress ? "row" : "none"} />', 1],
  ['<PressableFeedback feedback="row" flush style={{ paddingVertical: 8 }} />', 0],
  ['<PressableFeedback feedback="row" style={{ paddingLeft: 16 }} />', 0],
])("reads %s", (code, total) => {
  expect(tightRows(parse(code))).toBe(total);
});

/** A row with a face or a logo that only fades: the fade barely shows on a wash or on glass. */
function fadingRows(tree: ts.SourceFile) {
  let total = 0;
  const visit = (node: ts.Node) => {
    if (
      ts.isJsxElement(node) &&
      node.openingElement.tagName.getText() === "PressableFeedback" &&
      /^$|"opacity"/.test(attribute(node.openingElement, "feedback")?.getText() ?? "") &&
      /<(PersonAvatar|Logo|PageRowText)\b/.test(node.getText()) &&
      /flexDirection: "row"/.test(styleText(tree, node.openingElement))
    )
      total += 1;
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

it("a row of a list takes the highlight when pressed, never a fade alone (H55)", () => {
  expect(countIn(["app", "components"], fadingRows)).toEqual({
    // The logos under an activity's title: a control as wide as what it shows, not a row.
    "components/company-stack.tsx": 1,
  });
});

it.each([
  ['<PressableFeedback style={{ flexDirection: "row" }}><Logo /></PressableFeedback>', 1],
  [
    '<PressableFeedback feedback="opacity" style={{ flexDirection: "row" }}><PersonAvatar /></PressableFeedback>',
    1,
  ],
  [
    '<PressableFeedback feedback="row" flush style={{ flexDirection: "row" }}><Logo /></PressableFeedback>',
    0,
  ],
  ['<PressableFeedback feedback="opacity"><Logo /></PressableFeedback>', 0],
])("tells a row that only fades: %s", (code, total) => {
  expect(fadingRows(parse(code))).toBe(total);
});
