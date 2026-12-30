import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// docs/design/ui-standard.md § Overlays: a dialog that saves something offers the way out beside it.
const SRC = resolve(process.cwd(), "src");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "design-system" ? [] : sourceFiles(path);
    return path.endsWith(".tsx") && !path.endsWith(".test.tsx") ? [path] : [];
  });
}

function footersThatSave(text: string): string[] {
  const source = ts.createSourceFile(
    "x.tsx",
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const footers: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) && node.tagName.getText() === "Modal") {
      for (const prop of node.attributes.properties) {
        if (!ts.isJsxAttribute(prop) || prop.name.getText() !== "footer") continue;
        const footer = prop.initializer?.getText() ?? "";
        if (footer.includes("<SubmitButton")) footers.push(footer);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return footers;
}

const cancelsFirst = (footer: string) => {
  const cancel = footer.indexOf('t("cancel")');
  return cancel !== -1 && cancel < footer.indexOf("<SubmitButton");
};

describe("the footer of a dialog that saves", () => {
  it("tells Cancel first from no Cancel", () => {
    const save = '<SubmitButton>{t("save")}</SubmitButton>';
    const cancel = '<Button onClick={close}>{t("cancel")}</Button>';
    expect(cancelsFirst(`{<>${cancel}${save}</>}`)).toBe(true);
    expect(cancelsFirst(`{<>${save}${cancel}</>}`)).toBe(false);
    expect(cancelsFirst(`{${save}}`)).toBe(false);
  });

  it("has Cancel before the main button", () => {
    const footers = sourceFiles(SRC).flatMap((file) =>
      footersThatSave(readFileSync(file, "utf8")).map((footer) => ({
        file: file.slice(SRC.length + 1),
        footer,
      })),
    );
    expect(footers.length).toBeGreaterThan(10);
    const wrong = footers.filter(({ footer }) => !cancelsFirst(footer));
    expect(wrong.map(({ file }) => file)).toEqual([]);
  });
});
