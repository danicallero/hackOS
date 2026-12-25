import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import ts from "typescript";
import { countIn, parse } from "./source-files";

const BAR_ITEMS = ["Stack.Toolbar.Button", "Stack.Toolbar.Menu"];

const tagOf = (node: ts.Node) =>
  ts.isJsxElement(node)
    ? node.openingElement.tagName.getText()
    : ts.isJsxSelfClosingElement(node)
      ? node.tagName.getText()
      : undefined;

function count(tree: ts.SourceFile, breaks: (node: ts.Node) => boolean) {
  let total = 0;
  const visit = (node: ts.Node) => {
    if (breaks(node)) total += 1;
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

function contains(node: ts.Node, tag: string): boolean {
  return tagOf(node) === tag || (ts.forEachChild(node, (child) => contains(child, tag)) ?? false);
}

/** iOS 27 folds what does not fit in a bar into a menu that shows each item's title. */
const unnamed = (tree: ts.SourceFile) =>
  count(
    tree,
    (node) =>
      BAR_ITEMS.includes(tagOf(node) ?? "") &&
      !contains(node, "Stack.Toolbar.Label") &&
      !/\btitle=/.test(node.getText()),
  );

/** The names a file gives to a filter it draws, so passing the name on counts as drawing it. */
function filterNames(tree: ts.SourceFile) {
  const names = new Set<string>();
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && contains(node, "FilterMenu"))
      names.add(node.name.getText());
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return names;
}

const mentions = (node: ts.Node, names: Set<string>): boolean =>
  (ts.isIdentifier(node) && names.has(node.text)) ||
  (ts.forEachChild(node, (child) => mentions(child, names)) ?? false);

/** A view of ours has no place in that menu, so a filter drawn as one disappears. */
function drawnFilters(tree: ts.SourceFile) {
  const names = filterNames(tree);
  return count(
    tree,
    (node) =>
      (tagOf(node) === "Stack.Toolbar.View" ||
        (ts.isPropertyAssignment(node) && node.name.getText() === "control")) &&
      (contains(node, "FilterMenu") || mentions(node, names)),
  );
}

const found = (breaks: (tree: ts.SourceFile) => number) => countIn(["app", "components"], breaks);

it("every button of a native bar has a name to show when it is folded (#1989)", () => {
  expect(found(unnamed)).toEqual({});
  expect(unnamed(parse('<Stack.Toolbar.Button icon="plus" />'))).toBe(1);
});

it("a filter never reaches a native bar as a view of its own (#1989, #1997)", () => {
  expect(found(drawnFilters)).toEqual({});
  expect(drawnFilters(parse("<Stack.Toolbar.View><FilterMenu /></Stack.Toolbar.View>"))).toBe(1);
  expect(drawnFilters(parse('const a = { id: "filter", control: <FilterMenu /> };'))).toBe(1);
  expect(
    drawnFilters(parse('const f = <FilterMenu />; const a = { id: "filter", control: f };')),
  ).toBe(1);
});

it("a choice refreshes the open menu instead of replacing its bar item, which closes it (#1989)", () => {
  const ios = join(dirname(require.resolve("react-native-screens/package.json")), "ios");
  const source = (file: string) => readFileSync(join(ios, file), "utf8");
  expect(source("RNSBarButtonItem.mm")).toContain("updateVisibleMenuWithBlock");
  expect(source("RNSScreenStackHeaderConfig.mm")).toContain("updateWithConfig:dict");
  expect(source("RNSScreenStackHeaderConfig.mm")).toContain("refreshVisibleMenuInView");
});
