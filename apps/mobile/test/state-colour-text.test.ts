/// <reference types="node" />
/**
 * The system hues are too light to read as text (H55): text takes `…Text` on the page, `on…Surface`
 * on a tint, or the page's ink. The plain tones are for marks and fills.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const ROOT = join(__dirname, "..");
const TONE = /^(accent|success|warning|destructive|purple)$/;
const TEXT_PROPERTY = /^(color|subtitleColor)$/;
const TEXT_VARIABLE = /^(color|ink|foreground|(action|error|label|text|time)Color)$/;

/** Files other work of #1935 is rewriting now, with what they still hold. It only shrinks. */
const PENDING: Record<string, number> = {
  "components/native-ui.tsx": 2,
  "components/scanner-transaction-status.tsx": 1,
  "components/sync-queue-screen.tsx": 9,
};

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sources(path);
    return entry.name.endsWith(".tsx") ? [path] : [];
  });
}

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

function textInPlainTone(code: string) {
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
  visit(ts.createSourceFile("x.tsx", code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  return count;
}

it("tells text from marks and fills", () => {
  expect(textInPlainTone("<Text style={{ color: colors.success }} />")).toBe(1);
  expect(textInPlainTone("const color = bad ? colors.destructive : colors.label;")).toBe(1);
  expect(textInPlainTone("<Text style={{ color: colors.successText }} />")).toBe(0);
  expect(textInPlainTone("<SymbolView tintColor={colors.success} />")).toBe(0);
  expect(textInPlainTone("const swipe = { color: colors.destructive, onPress };")).toBe(0);
});

it("no text is drawn in a plain state tone", () => {
  const found: Record<string, number> = {};
  for (const path of [...sources(join(ROOT, "app")), ...sources(join(ROOT, "components"))]) {
    const count = textInPlainTone(readFileSync(path, "utf8"));
    if (count) found[relative(ROOT, path)] = count;
  }
  expect(found).toEqual(PENDING);
});
