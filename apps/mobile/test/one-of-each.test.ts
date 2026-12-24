import ts from "typescript";
import { countIn, sources } from "./source-files";

/** Pairs the next change of #1935 joins. It only shrinks. */
const PENDING = [
  "ActionTile",
  "Celebration",
  "ExpandableText",
  "FieldRow",
  "GroupHeader",
  "MarkdownText",
];

/** One component drawn for each platform is one component. */
const withoutPlatform = (path: string) => path.replace(/(\.(ios|android|native|web))?\.tsx?$/, "");

function componentNames(tree: ts.SourceFile) {
  return tree.statements.flatMap((node) =>
    ts.isFunctionDeclaration(node) && /^[A-Z]/.test(node.name?.text ?? "") ? [node.name!.text] : [],
  );
}

it("no two components share a name (H55)", () => {
  const files = new Map<string, Set<string>>();
  for (const { path, tree } of sources(["components"])) {
    for (const name of componentNames(tree)) {
      files.set(name, (files.get(name) ?? new Set()).add(withoutPlatform(path)));
    }
  }
  const repeated = [...files].filter(([, paths]) => paths.size > 1).map(([name]) => name);
  expect(repeated.sort()).toEqual(PENDING);
});

/** A row that opens something takes `onPress`, so its name, chevron and highlight are always the same. */
function wrappedRows(tree: ts.SourceFile) {
  let total = 0;
  const visit = (node: ts.Node) => {
    if (
      ts.isJsxElement(node) &&
      node.openingElement.tagName.getText() === "PressableFeedback" &&
      node.children.some(
        (child) => ts.isJsxSelfClosingElement(child) && child.tagName.getText() === "InfoRow",
      )
    ) {
      total += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

it("no InfoRow is wrapped in a control of its own (H55)", () => {
  expect(countIn(["app", "components"], wrappedRows)).toEqual({});
});

const RULE_SIZE = /^(height|width|border(Top|Bottom|Left|Right|Start|End)?Width)$/;

/** Half a point is 1.5 pixels at 3x: between two rows it came out as two pixels, one or none. */
function halfPointRules(tree: ts.SourceFile) {
  let total = 0;
  const isHalf = (node: ts.Expression): boolean =>
    ts.isConditionalExpression(node)
      ? isHalf(node.whenTrue) || isHalf(node.whenFalse)
      : ts.isNumericLiteral(node) && Number(node.text) === 0.5;
  const visit = (node: ts.Node) => {
    if (
      ts.isPropertyAssignment(node) &&
      RULE_SIZE.test(node.name.getText()) &&
      isHalf(node.initializer)
    ) {
      total += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

it("every line between rows is a whole pixel (H55)", () => {
  expect(countIn(["app", "components"], halfPointRules)).toEqual({});
});
