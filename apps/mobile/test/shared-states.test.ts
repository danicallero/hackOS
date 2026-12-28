/** One way to load more of a list, open a searchable sheet and report a failure (H55, #2014). */

import ts from "typescript";
import { countIn, sources } from "./source-files";

type Element = ts.JsxOpeningElement | ts.JsxSelfClosingElement;

function elements(tree: ts.Node) {
  const found: Element[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) found.push(node);
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

const tag = (element: Element) => element.tagName.getText();
const has = (element: Element, attribute: RegExp) =>
  element.attributes.properties.some((property) => attribute.test(property.getText()));

it("a list that loads more ends in ListFooter", () => {
  const without = sources(["app", "components"])
    .filter(({ tree }) => /\b(useInfiniteList|useEndReached)\(/.test(tree.text))
    .filter(({ tree }) => !elements(tree).some((element) => tag(element) === "ListFooter"))
    .map(({ path }) => path);
  // The page frame only passes the end of its scroll on.
  expect(without).toEqual(["components/titled-page.tsx"]);
});

function searchSheetsByHand(tree: ts.SourceFile) {
  let total = 0;
  const visit = (node: ts.Node) => {
    if (
      ts.isJsxElement(node) &&
      tag(node.openingElement) === "ModalSheet" &&
      elements(node).some((element) => tag(element) === "SearchField")
    ) {
      total += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

it("a sheet with a search is a PickerSheet", () => {
  expect(countIn(["app", "components"], searchSheetsByHand)).toEqual({
    "components/picker-sheet.tsx": 1,
  });
});

it("no sheet is drawn by hand over the page", () => {
  const drawn = countIn(
    ["app", "components"],
    (tree) =>
      elements(tree).filter(
        (element) =>
          tag(element) === "WindowModal" &&
          has(element, /^animationType="slide"/) &&
          has(element, /^transparent/),
      ).length,
  );
  expect(drawn).toEqual({
    // Android's pieces for what iOS draws itself: the sheet and the time wheel.
    "components/app-sheet.tsx": 1,
    "components/date-time-field.tsx": 1,
  });
});

/** The line under a form may be below the fold: a failed action is `showError`. */
function errorTexts(tree: ts.SourceFile) {
  let total = 0;
  const visit = (node: ts.Node) => {
    if (
      ts.isJsxElement(node) &&
      node.openingElement.tagName.getText() === "Text" &&
      node.children.some(
        (child) =>
          ts.isJsxExpression(child) &&
          child.expression !== undefined &&
          /^(error|\w+Error)$/.test(child.expression.getText()),
      )
    ) {
      total += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

it("a failure is not a line of text in the page", () => {
  // A field's own error sits under that field.
  expect(countIn(["app", "components"], errorTexts)).toEqual({
    "components/auth-ui.tsx": 1,
    "components/native-ui.tsx": 1,
  });
});

/** `items.length === 0 && <Text>` is a state of its own: `NoResultsState` or `EmptyState`. */
function emptyListTexts(tree: ts.SourceFile) {
  let total = 0;
  const isText = (node: ts.Expression): boolean => {
    const inner = ts.isParenthesizedExpression(node) ? node.expression : node;
    return ts.isJsxElement(inner) && inner.openingElement.tagName.getText() === "Text";
  };
  const emptyList = /\.length === 0/;
  const visit = (node: ts.Node) => {
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
      emptyList.test(node.left.getText()) &&
      isText(node.right)
    ) {
      total += 1;
    }
    if (
      ts.isConditionalExpression(node) &&
      emptyList.test(node.condition.getText()) &&
      isText(node.whenTrue)
    ) {
      total += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

it("an empty list is not written by hand", () => {
  expect(countIn(["app", "components"], emptyListTexts)).toEqual({});
});
