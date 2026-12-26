import ts from "typescript";
import { countIn } from "./source-files";

const SYSTEM = new Set(["Alert", "ActionSheetIOS"]);

/** Android's system alert is Material, so only `lib/alert.ts` may reach for either. */
it("asks through lib/alert.ts and never through the system (H55)", () => {
  const imported = countIn(["app", "components", "lib"], (tree) => {
    let count = 0;
    for (const node of tree.statements) {
      if (!ts.isImportDeclaration(node)) continue;
      if ((node.moduleSpecifier as ts.StringLiteral).text !== "react-native") continue;
      const names = node.importClause?.namedBindings;
      if (names && ts.isNamedImports(names))
        count += names.elements.filter((name) =>
          SYSTEM.has((name.propertyName ?? name.name).text),
        ).length;
    }
    return count;
  });
  expect(imported).toEqual({ "lib/alert.ts": 2 });
});
