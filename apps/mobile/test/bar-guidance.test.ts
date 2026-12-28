import ts from "typescript";
import { countIn, parse } from "./source-files";

/** The lists of buttons a file hands to a bar. */
const isBarList = (node: ts.Node): node is ts.ArrayLiteralExpression =>
  ts.isArrayLiteralExpression(node) &&
  ((ts.isJsxExpression(node.parent) &&
    ts.isJsxAttribute(node.parent.parent) &&
    ["actions", "left", "right"].includes(node.parent.parent.name.getText())) ||
    /\bHeaderAction\[\]/.test(node.parent.getText().slice(0, 80)) ||
    (ts.isConditionalExpression(node.parent) &&
      /\bHeaderAction\[\]/.test(node.parent.parent.getText().slice(0, 80))));

/** `{ … }`, `can && { … }` and `can ? { … } : …` all put one button in the bar. */
function buttons(node: ts.Node): ts.ObjectLiteralExpression[] {
  if (ts.isObjectLiteralExpression(node)) return [node];
  if (ts.isBinaryExpression(node)) return buttons(node.right);
  if (ts.isConditionalExpression(node))
    return [...buttons(node.whenTrue), ...buttons(node.whenFalse)];
  if (ts.isParenthesizedExpression(node)) return buttons(node.expression);
  return [];
}

const value = (button: ts.ObjectLiteralExpression, name: string) =>
  button.properties
    .find((property) => property.name?.getText() === name)
    ?.getText()
    .replace(/^\w+:\s*/, "");

function count(tree: ts.SourceFile, breaks: (button: ts.ObjectLiteralExpression) => boolean) {
  let total = 0;
  const visit = (node: ts.Node) => {
    if (isBarList(node)) total += node.elements.flatMap(buttons).filter(breaks).length;
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

const quietAdd = (tree: ts.SourceFile) =>
  count(
    tree,
    (button) => value(button, "icon") === '"plus"' && value(button, "prominent") !== "true",
  );
const OUTLINED = /\.circle(\.fill)?"/;
const outlined = (tree: ts.SourceFile) =>
  count(tree, (button) => OUTLINED.test(value(button, "icon") ?? ""));

function outlinedCircles(tree: ts.SourceFile) {
  let total = 0;
  const visit = (node: ts.Node) => {
    if (
      (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) &&
      node.tagName.getText() === "GlassIconButton" &&
      node.attributes.properties.some(
        (attribute) =>
          ts.isJsxAttribute(attribute) &&
          attribute.name.getText() === "icon" &&
          OUTLINED.test(attribute.initializer?.getText() ?? ""),
      )
    )
      total += 1;
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

const found = (breaks: (tree: ts.SourceFile) => number) => countIn(["app", "components"], breaks);

it("the + of a bar is its one prominent button (H55)", () => {
  expect(found(quietAdd)).toEqual({});
  expect(quietAdd(parse('<TitledPage actions={[can && { icon: "plus" }]} />'))).toBe(1);
  expect(quietAdd(parse('<TitledPage actions={[{ icon: "plus", prominent: true }]} />'))).toBe(0);
});

it("a symbol in a bar has no outline inside the capsule's own (H55)", () => {
  expect(found(outlined)).toEqual({});
  expect(outlined(parse('<HeaderActions right={[{ icon: "questionmark.circle" }]} />'))).toBe(1);
  expect(outlined(parse('const a: HeaderAction[] = glass ? [{ icon: "info.circle" }] : [];'))).toBe(
    1,
  );
});

it("a symbol in a glass circle has no outline of its own (H55)", () => {
  expect(found(outlinedCircles)).toEqual({});
  expect(outlinedCircles(parse('<GlassIconButton icon="questionmark.circle" />'))).toBe(1);
  expect(outlinedCircles(parse('<GlassIconButton icon="questionmark" />'))).toBe(0);
});
