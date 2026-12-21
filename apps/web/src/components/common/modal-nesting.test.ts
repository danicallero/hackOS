import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// docs/DESIGN.md §5 "One overlay at a time": a dialog never opens inside another
// overlay's JSX, including JSX passed through its props (footer, headerActions).
const SRC = resolve(process.cwd(), "src");
const DIALOGS = new Set(["Modal", "AlertModal"]);
const OVERLAYS = new Set([...DIALOGS, "SidePanelEditor"]);
// The nestings that predate the rule. The list only shrinks: moving one of these confirmations
// inline must also delete its line here.
const BASELINE = [
  "app/(app)/applications/[id]/duplicates-tab.tsx AlertModal inside Modal",
  "app/(app)/help-desk/requests/request-editor.tsx AlertModal inside Modal",
  "app/(app)/logistics/stats/stats-visibility.tsx AlertModal inside Modal",
  "app/(app)/schedule/schedule-form-modal.tsx AlertModal inside SidePanelEditor",
  "app/(app)/users/invitations-tab.tsx AlertModal inside SidePanelEditor",
  "components/applications/review-modal.tsx AlertModal inside Modal",
  "components/applications/review-modal.tsx AlertModal inside Modal",
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return path.endsWith(".tsx") && !path.endsWith(".test.tsx") ? [path] : [];
  });
}

function tagName(node: ts.Node): string | null {
  if (ts.isJsxElement(node)) return node.openingElement.tagName.getText();
  if (ts.isJsxSelfClosingElement(node)) return node.tagName.getText();
  return null;
}

function nestedDialogs(file: string, text: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  function visit(node: ts.Node, overlay: string | null) {
    const tag = tagName(node);
    if (tag && DIALOGS.has(tag) && overlay) {
      found.push(`${relative(SRC, file)} ${tag} inside ${overlay}`);
    }
    const next = tag && OVERLAYS.has(tag) ? tag : overlay;
    ts.forEachChild(node, (child) => visit(child, next));
  }
  visit(source, null);
  return found;
}

describe("dialog nesting", () => {
  it("finds a dialog inside another overlay, also through a prop", () => {
    const sample = `
      const a = <SidePanelEditor title="x"><AlertModal open /></SidePanelEditor>;
      const b = <Modal title="x" footer={<Modal title="y" />} />;
      const c = <><Modal title="x" /><AlertModal open /></>;
    `;
    expect(nestedDialogs(join(SRC, "sample.tsx"), sample)).toEqual([
      "sample.tsx AlertModal inside SidePanelEditor",
      "sample.tsx Modal inside Modal",
    ]);
  });

  it("adds no Modal or AlertModal inside another overlay in the app", () => {
    const found = sourceFiles(SRC).flatMap((file) =>
      nestedDialogs(file, readFileSync(file, "utf8")),
    );
    expect(found.sort()).toEqual([...BASELINE].sort());
  });
});
