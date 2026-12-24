/**
 * The system hues are too light to read as text (H55): text takes `…Text` on the page, `on…Surface`
 * on a tint, or the page's ink. The plain tones are for marks and fills.
 */

import ts from "typescript";
import { countIn, parse } from "./source-files";

const TONE = /^(accent|success|warning|destructive|purple)$/;
const TEXT_PROPERTY = /^(color|subtitleColor)$/;
const TEXT_VARIABLE = /^(color|ink|foreground|(action|error|label|text|time)Color)$/;

function usesTone(node: ts.Node): boolean {
  if (
    ts.isPropertyAccessExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === "colors" &&
    TONE.test(node.name.text)
  ) {
    return true;
  }
  return Boolean(ts.forEachChild(node, usesTone));
}

/** `{ icon, color, onPress }` describes a swipe action, whose colour is its fill. */
function isSwipeAction(node: ts.PropertyAssignment) {
  return (
    ts.isObjectLiteralExpression(node.parent) &&
    node.parent.properties.some((property) => property.name?.getText() === "onPress")
  );
}

function textInPlainTone(tree: ts.SourceFile) {
  let count = 0;
  const visit = (node: ts.Node) => {
    const colours =
      (ts.isPropertyAssignment(node) &&
        TEXT_PROPERTY.test(node.name.getText()) &&
        !isSwipeAction(node)) ||
      (ts.isJsxAttribute(node) && node.name.getText() === "subtitleColor") ||
      (ts.isVariableDeclaration(node) && TEXT_VARIABLE.test(node.name.getText()));
    if (colours && node.initializer && usesTone(node.initializer)) count += 1;
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return count;
}

const isInk = (node: ts.Node) => ts.isIdentifier(node) && /^(ink|useInk)$/.test(node.text);

function mentions(node: ts.Node, found: (node: ts.Node) => boolean): boolean {
  return found(node) || Boolean(ts.forEachChild(node, (child) => mentions(child, found)));
}

/** A component that takes the page's ink is drawn on washes, where the blue and the red sink. */
function markIgnoringInk(tree: ts.SourceFile) {
  if (!mentions(tree, isInk)) return 0;
  let count = 0;
  const visit = (node: ts.Node) => {
    if (
      ts.isJsxAttribute(node) &&
      /^(tintColor|color)$/.test(node.name.getText()) &&
      node.initializer &&
      usesTone(node.initializer) &&
      !mentions(node.initializer, isInk)
    ) {
      count += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return count;
}

it("tells text from marks and fills", () => {
  expect(textInPlainTone(parse("<Text style={{ color: colors.success }} />"))).toBe(1);
  expect(textInPlainTone(parse("const color = bad ? colors.destructive : colors.label;"))).toBe(1);
  expect(textInPlainTone(parse("<Text style={{ color: colors.successText }} />"))).toBe(0);
  expect(textInPlainTone(parse("<SymbolView tintColor={colors.success} />"))).toBe(0);
  expect(textInPlainTone(parse("const swipe = { color: colors.destructive, onPress };"))).toBe(0);
});

it("no text is drawn in a plain state tone", () => {
  expect(countIn(["app", "components"], textInPlainTone)).toEqual({});
});

it("no mark ignores the ink of the page it is drawn on (#1948)", () => {
  const mark = "<SymbolView tintColor={colors.accent} />";
  expect(markIgnoringInk(parse(`const ink = useInk(); ${mark}`))).toBe(1);
  expect(markIgnoringInk(parse(mark))).toBe(0);
  expect(countIn(["app", "components"], markIgnoringInk)).toEqual({});
});
