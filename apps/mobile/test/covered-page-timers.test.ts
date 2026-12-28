/** A page stays mounted under those opened over it, so what it repeats has to stop there. (H55) */

import ts from "typescript";
import { countIn, parse } from "./source-files";

function unguarded(tree: ts.SourceFile): number {
  let found = 0;
  const visit = (node: ts.Node, inView: boolean) => {
    const called = ts.isCallExpression(node) ? node.expression.getText(tree) : "";
    if (called === "setInterval" && !inView) found++;
    ts.forEachChild(node, (child) => visit(child, inView || called === "useFocusEffect"));
  };
  visit(tree, false);
  return found;
}

it("tells a timer that stops with the page from one that does not", () => {
  expect(unguarded(parse("useEffect(() => { setInterval(tick, 5); }, []);"))).toBe(1);
  expect(
    unguarded(parse("useFocusEffect(useCallback(() => { setInterval(tick, 5); }, []));")),
  ).toBe(0);
});

/** No page opens over these: a coach mark holds the screen, and an account being deleted has no way on. */
it("no page repeats work while another one covers it", () => {
  expect(countIn(["app", "components"], unguarded)).toEqual({
    "components/coach-mark.tsx": 1,
    "components/delete-account-screen.tsx": 1,
    "components/pending-removal-screen.tsx": 2,
  });
});
