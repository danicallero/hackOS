#!/usr/bin/env node
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const roots = ["apps/web/src/app", "apps/web/src/components"];
const baselinePath = "scripts/check-patterns.baseline.json";
const primitives = new Set([
  "page-header.tsx",
  "list-toolbar.tsx",
  "data-table.tsx",
  "page-section.tsx",
  "form-rows.tsx",
  "status-badge.tsx",
  "empty-state.tsx",
  "icon-button.tsx",
  "search-field.tsx",
  "tab-bar.tsx",
  "modal.tsx",
  "side-panel-editor.tsx",
]);
const tableGrids = [
  "apps/web/src/app/(app)/schedule/",
  "apps/web/src/components/logistics/rsvp-matrix.tsx",
];
const violations = [];
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (path !== "apps/web/src/components/ui") walk(path);
    } else if (
      /\.[jt]sx?$/.test(path) &&
      !/\.(?:test|spec)\.[jt]sx?$/.test(path) &&
      !(path.startsWith("apps/web/src/components/common/") && primitives.has(entry.name))
    )
      scan(path);
  }
}
function scan(file) {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const report = (node, rule) => {
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
    violations.push(`${file}:${line}: ${rule}`);
  };
  function visit(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const name = node.moduleSpecifier.text;
      if (/\/(?:section-card|ui\/card|ui\/badge|ui\/dialog)$/.test(name))
        report(node, "banned component import");
      if (/\/ui\/table$/.test(name) && !tableGrids.some((path) => file.startsWith(path)))
        report(node, "raw table import");
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(source);
      const attrs = node.attributes.properties;
      const has = (name) =>
        attrs.some((a) => ts.isJsxAttribute(a) && a.name.getText(source) === name);
      if (tag === "table" && !tableGrids.some((path) => file.startsWith(path)))
        report(node, "raw table");
      if (tag === "DataTable" && has("searchable")) report(node, "DataTable searchable");
      if (tag === "PageHeader" && has("actions")) report(node, "PageHeader actions");
      const children = ts.isJsxElement(node.parent)
        ? node.parent.children.filter((child) => !ts.isJsxText(child) || child.text.trim())
        : [];
      const iconOnly =
        children.length === 1 &&
        (ts.isJsxSelfClosingElement(children[0]) || ts.isJsxElement(children[0])) &&
        /^[A-Z]/.test(
          (ts.isJsxElement(children[0]) ? children[0].openingElement : children[0]).tagName.getText(
            source,
          ),
        );
      if (
        tag === "Button" &&
        (iconOnly ||
          has("aria-label") ||
          attrs.some(
            (a) =>
              ts.isJsxAttribute(a) &&
              a.name.getText(source) === "size" &&
              /icon/.test(a.getText(source)),
          ))
      )
        report(node, "icon-only Button");
      if (
        /^(?:Button|IconButton|Input|SelectTrigger|SearchField|button|input|select)$/.test(tag) &&
        attrs.some(
          (a) =>
            ts.isJsxAttribute(a) &&
            a.name.getText(source) === "className" &&
            /(?:^|[\s"'`:(])(?:h-(?:7|8|9|10)|size-(?:7|8))(?![\w-])/.test(a.getText(source)),
        )
      )
        report(node, "control height utility");
    }
    if (
      (ts.isStringLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node)) &&
      /(?:^|[\s:])(?:duration|ease)-(?!\(--(?:motion|ease)-)[\w[\].-]+/.test(node.text)
    )
      report(node, "motion utility");
    ts.forEachChild(node, visit);
  }
  visit(source);
}
for (const root of roots) walk(root);
const current = [...new Set(violations)].sort();
if (process.argv.includes("--write-baseline")) {
  writeFileSync(baselinePath, `${JSON.stringify(current, null, 2)}\n`);
  console.log(`Wrote ${current.length} baseline violations to ${baselinePath}`);
} else {
  const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
  const known = new Set(baseline);
  const found = new Set(current);
  const added = current.filter((entry) => !known.has(entry));
  const stale = baseline.filter((entry) => !found.has(entry));
  for (const entry of added) console.error(`NEW ${entry}`);
  for (const entry of stale) console.error(`STALE ${entry}`);
  if (added.length || stale.length) process.exitCode = 1;
  else console.log(`Pattern guard passed (${current.length} baseline violations).`);
}
