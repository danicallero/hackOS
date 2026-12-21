import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { COMPONENT_DOCS } from "./doc-views";
import { DESIGN_SYSTEM_ENTRIES } from "./registry";

const root = process.cwd();
const files = ["components/ui", "components/common", "components/layout"].flatMap((dir) =>
  readdirSync(resolve(root, "src", dir))
    .filter((file) => /(?<!\.test)\.tsx$/.test(file))
    .map((file) => join(root, "src", dir, file)),
);

const config = ts.getParsedCommandLineOfConfigFile(
  join(root, "tsconfig.json"),
  {},
  {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: () => {},
  },
);
const program = ts.createProgram(files, { ...config?.options, noEmit: true });
const checker = program.getTypeChecker();

/** Every exported component's props: name to whether a caller must pass it. */
const components = new Map<string, Map<string, boolean>>();
for (const file of files) {
  const source = program.getSourceFile(file);
  const module = source && checker.getSymbolAtLocation(source);
  if (!module) continue;
  for (const symbol of checker.getExportsOfModule(module)) {
    if (!/^[A-Z][a-z]/.test(symbol.name)) continue;
    const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    const signature = checker.getTypeOfSymbol(target).getCallSignatures()[0];
    const parameter = signature?.parameters[0];
    if (!parameter) continue;
    const type = checker.getTypeOfSymbol(parameter);
    const members = (type.isUnion() ? type.types : [type]).map((member) => member.getProperties());
    const props = new Map<string, boolean>();
    for (const prop of members.flat()) {
      const required = members.every((member) =>
        member.some(
          (other) => other.name === prop.name && !(other.flags & ts.SymbolFlags.Optional),
        ),
      );
      props.set(prop.name, required);
    }
    components.set(symbol.name, props);
  }
}

/** Rows that stand for a member of a prop's value, or for passed-through attributes. */
const NOT_A_PROP = /[.…]|\[\]/;

/** "PageRow href / title" documents `href` and `title` of `PageRow`. */
function documentedProps(name: string, entry: string) {
  let owner = entry;
  return NOT_A_PROP.test(name)
    ? []
    : name.split(/[\s,/]+/).flatMap((token) => {
        if (/^[A-Z]/.test(token)) {
          owner = token;
          return [];
        }
        return [{ owner, prop: token }];
      });
}

describe("design-system props tables", () => {
  // Form is react-hook-form's context: its "props" are the hook's methods.
  const documented = DESIGN_SYSTEM_ENTRIES.filter(
    (entry) => entry.id !== "form" && COMPONENT_DOCS[entry.id] && components.has(entry.name ?? ""),
  ).map((entry) => ({
    id: entry.id,
    name: entry.name ?? "",
    rows: COMPONENT_DOCS[entry.id].props,
  }));

  it("names only props the component accepts, and marks required ones truthfully", () => {
    const wrong = documented.flatMap(({ id, name, rows }) =>
      rows.flatMap((row) => {
        const named = documentedProps(row.name, name);
        const unknown = named.filter(({ owner, prop }) => !components.get(owner)?.has(prop));
        if (unknown.length > 0) {
          return unknown.map(({ owner, prop }) => `${id}: ${owner} has no "${prop}"`);
        }
        const required = named.some(({ owner, prop }) => components.get(owner)?.get(prop));
        if (named.length === 0 || required === Boolean(row.required)) return [];
        return [`${id}: "${row.name}" is ${required ? "required" : "optional"}`];
      }),
    );
    expect(wrong).toEqual([]);
  });

  it("documents every prop a caller must pass", () => {
    const missing = documented.flatMap(({ id, name, rows }) => {
      const listed = rows.flatMap((row) => documentedProps(row.name, name));
      return [...(components.get(name) ?? [])]
        .filter(([prop, required]) => required && prop !== "children")
        .filter(([prop]) => !listed.some((item) => item.owner === name && item.prop === prop))
        .map(([prop]) => `${id}: ${prop}`);
    });
    expect(missing).toEqual([]);
  });
});
