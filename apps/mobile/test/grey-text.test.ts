/**
 * The page's greys sink into a colour wash, and the lightest one is not for reading (#2005): a page
 * with a wash takes the `wash…` greys or its ink, and a placeholder has a colour of its own.
 */

import ts from "typescript";
import { countIn, parse } from "./source-files";

const WASH =
  /^(DetailPage|ActivityBackdrop|ImageBackdrop|ProjectBackdrop|HelpBackdrop|WashInk|useInk)$/;
const PAGE_GREY = /^(secondaryLabel|tertiaryLabel)$/;

function some(node: ts.Node, found: (node: ts.Node) => boolean): boolean {
  return found(node) || Boolean(ts.forEachChild(node, (child) => some(child, found)));
}

function count(node: ts.Node, found: (node: ts.Node) => boolean): number {
  let total = found(node) ? 1 : 0;
  ts.forEachChild(node, (child) => {
    total += count(child, found);
  });
  return total;
}

function pageGreyOnWash(tree: ts.SourceFile) {
  if (!some(tree, (node) => ts.isIdentifier(node) && WASH.test(node.text))) return 0;
  return count(
    tree,
    (node) =>
      ts.isPropertyAccessExpression(node) &&
      node.expression.getText() === "colors" &&
      PAGE_GREY.test(node.name.text),
  );
}

/** Only what is switched off may be this faint. */
const isDisabledCase = (node: ts.Node) =>
  ts.isConditionalExpression(node.parent) &&
  node.parent.whenTrue === node &&
  node.parent.condition.getText() === "disabled";

function textInFaintGrey(tree: ts.SourceFile) {
  const isFaint = (node: ts.Node) =>
    ts.isPropertyAccessExpression(node) &&
    /^(tertiaryLabel|washTertiaryLabel|onBackdropTertiary)$/.test(node.name.text) &&
    !isDisabledCase(node);
  return count(tree, (node) => {
    const colours =
      (ts.isPropertyAssignment(node) && node.name.getText() === "color") ||
      (ts.isJsxAttribute(node) && /^(color|placeholderTextColor)$/.test(node.name.getText())) ||
      (ts.isVariableDeclaration(node) && /[a-z]Color$/.test(node.name.getText()));
    return colours && Boolean(node.initializer) && some(node.initializer as ts.Node, isFaint);
  });
}

it("tells the page's greys from a wash's", () => {
  const text = "<Text style={{ color: colors.secondaryLabel }} />";
  expect(pageGreyOnWash(parse(`const ink = useInk(); ${text}`))).toBe(1);
  expect(pageGreyOnWash(parse(text))).toBe(0);
  expect(
    pageGreyOnWash(
      parse("<DetailPage><Text style={{ color: colors.washSecondaryLabel }} /></DetailPage>"),
    ),
  ).toBe(0);
});

it("tells text to read from marks and what is switched off", () => {
  expect(textInFaintGrey(parse("<TextInput placeholderTextColor={ink.tertiaryLabel} />"))).toBe(1);
  expect(textInFaintGrey(parse("<Text style={{ color: colors.tertiaryLabel }} />"))).toBe(1);
  expect(textInFaintGrey(parse("<SymbolView tintColor={ink.tertiaryLabel} />"))).toBe(0);
  expect(
    textInFaintGrey(parse("<Text style={{ color: disabled ? ink.tertiaryLabel : ink.label }} />")),
  ).toBe(0);
});

it("no page with a wash takes the greys of a plain page", () => {
  // `PAGE_INK` is where the plain page's greys are named.
  const { "components/form-ink.ts": _ink, ...found } = countIn(
    ["app", "components"],
    pageGreyOnWash,
  );
  expect(found).toEqual({});
});

it("no text to read is in the lightest grey", () => {
  expect(countIn(["app", "components"], textInFaintGrey)).toEqual({});
});
