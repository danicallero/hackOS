/**
 * What the system decides has to be read when it is used (H55): the scheme can change while the
 * app is open, and Liquid Glass is not the same question as the iOS version.
 */

import ts from "typescript";
import { countIn, parse } from "./source-files";

const DIRECTORIES = ["app", "components", "lib"];

/** Android's tokens resolve when read, so one read as the file loads keeps the first scheme. */
function coloursReadOnce(tree: ts.SourceFile) {
  let count = 0;
  const visit = (node: ts.Node) => {
    if (ts.isFunctionLike(node)) return;
    const token = ts.isPropertyAccessExpression(node) && node.expression.getText(tree) === "colors";
    const ink = ts.isSpreadAssignment(node) && /_INK$/.test(node.expression.getText(tree));
    if (token || ink) count += 1;
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return count;
}

/** The blur of `ambient-hero.tsx` asks for an Android version, which is the only way to know. */
function glassByVersion(tree: ts.SourceFile) {
  let count = 0;
  const visit = (node: ts.Node) => {
    if (
      ts.isBinaryExpression(node) &&
      node.left.getText(tree).includes("Platform.Version") &&
      node.right.getText(tree) === "26"
    ) {
      count += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return count;
}

it("tells a colour read once from one read on each render", () => {
  expect(coloursReadOnce(parse("const chip = { color: colors.label };"))).toBe(1);
  expect(coloursReadOnce(parse("const ink = { ...PAGE_INK };"))).toBe(1);
  expect(
    coloursReadOnce(parse("const Chip = () => <Text style={{ color: colors.label }} />;")),
  ).toBe(0);
  expect(coloursReadOnce(parse("const ink = { get label() { return colors.label; } };"))).toBe(0);
});

it("no colour is read as a file loads", () => {
  expect(countIn(DIRECTORIES, coloursReadOnce)).toEqual({});
});

it("nothing takes the iOS version for Liquid Glass", () => {
  expect(glassByVersion(parse("const glass = Number(Platform.Version) >= 26;"))).toBe(1);
  expect(countIn(DIRECTORIES, glassByVersion)).toEqual({});
});
