import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import en from "@hackos/shared/locales/en/web.json";
import es from "@hackos/shared/locales/es/web.json";
import gl from "@hackos/shared/locales/gl/web.json";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// docs/ui-standard.md §4: a confirmation asks a question, so the person reads what will happen
// before pressing the button. These two are prompts, not the confirmation of an action.
const PROMPTS = new Set(["accountRemovalPasswordTitle", "unsavedChanges"]);
const SRC = resolve(process.cwd(), "src");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "design-system" ? [] : sourceFiles(path);
    return path.endsWith(".tsx") && !path.endsWith(".test.tsx") ? [path] : [];
  });
}

/** Literal message keys passed as the first argument of `t(...)` in an AlertModal title. */
function alertTitleKeys(text: string): string[] {
  const source = ts.createSourceFile(
    "x.tsx",
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const keys: string[] = [];
  const literals = (node: ts.Node) => {
    if (ts.isConditionalExpression(node)) {
      literals(node.whenTrue);
      literals(node.whenFalse);
    } else if (ts.isStringLiteral(node)) keys.push(node.text);
  };
  const calls = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.expression.getText() === "t" && node.arguments[0]) {
      literals(node.arguments[0]);
    } else ts.forEachChild(node, calls);
  };
  const visit = (node: ts.Node) => {
    if (
      (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) &&
      node.tagName.getText() === "AlertModal"
    ) {
      for (const prop of node.attributes.properties) {
        if (ts.isJsxAttribute(prop) && prop.name.getText() === "title" && prop.initializer) {
          calls(prop.initializer);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return keys;
}

describe("confirmation titles", () => {
  it("reads both branches of a conditional title", () => {
    expect(
      alertTitleKeys(`<AlertModal title={a ? t("cancel", { x }) : t(b ? "save" : "undo")} />`),
    ).toEqual(["cancel", "save", "undo"]);
  });

  it("are questions in every language", () => {
    const keys = new Set(sourceFiles(SRC).flatMap((f) => alertTitleKeys(readFileSync(f, "utf8"))));
    expect(keys.size).toBeGreaterThan(30);
    const messages: Record<string, Record<string, string>> = { es, gl, en };
    const statements = [...keys]
      .filter((key) => !PROMPTS.has(key))
      .flatMap((key) =>
        Object.entries(messages)
          .filter(([, copy]) => !copy[key]?.endsWith("?"))
          .map(([language, copy]) => `${language} ${key}: ${copy[key]}`),
      );
    expect(statements).toEqual([]);
  });
});
