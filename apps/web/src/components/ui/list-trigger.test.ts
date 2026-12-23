import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// docs/design-web.md § Lists that open: a Button fills on hover and shrinks when pressed, so a
// field drawn with it moves as its list opens.
const SRC = resolve(process.cwd(), "src");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return path.endsWith(".tsx") && !path.endsWith(".test.tsx") ? [path] : [];
  });
}

function isField(node: ts.Node, text: string): boolean {
  return /\bselectChevron\b|\bpickerTrigger\b|role="combobox"/.test(text) || opensPicker(node);
}

function opensPicker(node: ts.Node): boolean {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ts.isJsxElement(parent))
      return parent.openingElement.tagName.getText() === "ComboboxTrigger";
  }
  return false;
}

function buttonFields(file: string, text: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  function visit(node: ts.Node) {
    const tag = ts.isJsxElement(node)
      ? node.openingElement.tagName.getText()
      : ts.isJsxSelfClosingElement(node)
        ? node.tagName.getText()
        : null;
    if ((tag === "Button" || tag === "IconButton") && isField(node, node.getText()))
      found.push(
        `${relative(SRC, file)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`,
      );
    ts.forEachChild(node, visit);
  }
  visit(source);
  return found;
}

describe("fields that open a list", () => {
  it("finds a field drawn with a Button", () => {
    const sample = `
      const a = <Button className={pickerTrigger}>City</Button>;
      const b = <Button>City<CaretDownIcon className={selectChevron} /></Button>;
      const c = <ComboboxTrigger asChild><Button>City</Button></ComboboxTrigger>;
      const d = <Button role="combobox" />;
      const e = <ComboboxTrigger asChild><FieldTrigger>City</FieldTrigger></ComboboxTrigger>;
      const f = <PopoverTrigger asChild><Button>Filter</Button></PopoverTrigger>;
    `;
    expect(buttonFields(join(SRC, "sample.tsx"), sample)).toEqual([
      "sample.tsx:2",
      "sample.tsx:3",
      "sample.tsx:4",
      "sample.tsx:5",
    ]);
  });

  it("uses FieldTrigger or SelectTrigger everywhere", () => {
    expect(
      sourceFiles(SRC).flatMap((file) => buttonFields(file, readFileSync(file, "utf8"))),
    ).toEqual([]);
  });
});

// H72, H55: a frame or a box drawn at the call site is how these controls drifted apart.
const OWNERS = ["components/ui/option-row.tsx", "components/ui/checkbox.tsx"];
const frameless =
  /<SelectTrigger\b(?:(?!<SelectValue)[\s\S])*?(?:BARE_FIELD|\bborder-0\b)/;
const drawnBox =
  /["`](?=(?:[^"`]*\s)?size-4\b)(?=[^"`]*\brounded-mark\b)(?=[^"`]*\bborder\b)[^"`]*["`]/;

describe("the look of a list", () => {
  it("finds a frameless trigger and a hand-drawn option box", () => {
    expect("<SelectTrigger id={id} className={BARE_FIELD}>").toMatch(frameless);
    expect("<SelectTrigger id={id}><SelectValue />").not.toMatch(frameless);
    expect('"flex size-4 rounded-mark border"').toMatch(drawnBox);
  });

  it("comes from Select bare and OptionBox", () => {
    const found = sourceFiles(SRC).flatMap((file) => {
      const path = relative(SRC, file);
      const text = readFileSync(file, "utf8");
      return [
        // An attached list draws the frame of its value.
        ...(frameless.test(text) && !text.includes("<SelectContent attached")
          ? [`${path}: Select bare`]
          : []),
        ...(drawnBox.test(text) && !OWNERS.includes(path) ? [`${path}: OptionBox`] : []),
      ];
    });
    expect(found).toEqual([]);
  });
});
