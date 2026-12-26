import ts from "typescript";
import { countIn, parse } from "./source-files";

const NOTHING = ["undefined", "null"];

const setsFlex = (node: ts.Expression) =>
  ts.isObjectLiteralExpression(node) &&
  node.properties.some((property) => property.name?.getText() === "flex");

/** `flex` that comes and goes: on `flex: a ? 1 : undefined` and on `a ? { flex: 1 } : null`. */
function switchedFlex(tree: ts.SourceFile) {
  let total = 0;
  const visit = (node: ts.Node) => {
    if (ts.isConditionalExpression(node)) {
      const sides = [node.whenTrue, node.whenFalse];
      const other = sides.find((side) => !NOTHING.includes(side.getText()));
      const ofFlex = ts.isPropertyAssignment(node.parent) && node.parent.name.getText() === "flex";
      if (other && sides.some((side) => NOTHING.includes(side.getText())))
        if (ofFlex || setsFlex(other)) total += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

it("a row that is sometimes a column shares its width with rowShare, not flex (#1997)", () => {
  expect(countIn(["app", "components"], switchedFlex)).toEqual({});
  expect(switchedFlex(parse("const a = { flex: stacked ? undefined : 1 };"))).toBe(1);
  expect(switchedFlex(parse("const a = stacked ? null : { flex: 1 };"))).toBe(1);
});
