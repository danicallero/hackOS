#!/usr/bin/env node
// The rules of `/design-system/components/form` and `label` that code alone can break.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const roots = ["apps/web/src/app", "apps/web/src/components"];
// Its "don't" examples break the rules on purpose.
const docSite = "apps/web/src/app/(public)/design-system/";
// One-line cells of a table that grow while written: a counter does not fit in the row.
const cellTextareas = [
  "apps/web/src/app/(app)/sponsor-merch/merch-columns.tsx",
  "apps/web/src/app/(app)/challenges/challenge-columns.tsx",
];
const LABELS = new Set([
  "Label",
  "FormLabel",
  "FieldRow",
  "RowLabel",
  "Field",
  "MultilingualInput",
  "RadioGroup",
  "RsvpAudienceRows",
]);
const CONTROLS =
  /^(?:Input|Textarea|SelectTrigger|Checkbox|DateTimeInput|EntityCombobox|MultiSelect|UserPicker|PasswordInput|LibraryPicker|HoursInput)$/;
const FIELDS = /^(?:Input|Textarea|DateTimeInput)$/;
const accountFields = "apps/web/src/components/auth/auth-fields.tsx";
const REQUIRED_TEXT = /^(?!wholeNumberRequired$)(?:required|\w+(?:Required|Missing))$/;

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return path.endsWith(".tsx") && !path.endsWith(".test.tsx") ? [path] : [];
  });

const isElement = (node) => ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node);
const tagOf = (node) => node.tagName.getText();
const attribute = (node, name) =>
  node.attributes.properties.find(
    (property) => ts.isJsxAttribute(property) && property.name.getText() === name,
  );
const has = (node, name) => {
  const found = attribute(node, name);
  return Boolean(found) && found.initializer?.getText() !== "{false}";
};
const text = (node, name) => {
  const value = attribute(node, name)?.initializer;
  if (!value) return undefined;
  return ts.isStringLiteral(value) ? `"${value.text}"` : value.getText().slice(1, -1).trim();
};

function walk(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

function elementsIn(node) {
  const found = [];
  walk(node, (child) => isElement(child) && found.push(child));
  return found;
}

/** A select without a placeholder always holds a value, so it cannot be skipped. */
const alwaysFilled = (elements) => {
  const values = elements.filter((child) => tagOf(child) === "SelectValue");
  return values.length > 0 && values.every((child) => !attribute(child, "placeholder"));
};

/** Names of the `z.object` properties that refuse an empty form value. */
function requiredKeys(source) {
  const required = new Set();
  const relaxed = new Set();
  walk(source, (node) => {
    if (!ts.isCallExpression(node) || node.expression.getText() !== "z.object") return;
    const shape = node.arguments[0];
    if (!shape || !ts.isObjectLiteralExpression(shape)) return;
    for (const property of shape.properties) {
      if (!ts.isPropertyAssignment(property)) continue;
      const rule = property.initializer.getText().replace(/\s+/g, "");
      const key = property.name.getText().replace(/["']/g, "");
      const refuses =
        /^z\.string\(\)(?:\.trim\(\))?\.(?:min\([1-9]|email\(|url\()/.test(rule) ||
        /^z\.(?:email|enum|url)\(/.test(rule);
      if (refuses && !/\.(?:optional|nullable|nullish|default|or)\(/.test(rule)) required.add(key);
      else relaxed.add(key);
    }
  });
  // Two schemas in a file can disagree about a name; only the names they agree on are checked.
  return new Set([...required].filter((key) => !relaxed.has(key)));
}

const problems = [];
for (const path of roots.flatMap(files)) {
  const code = readFileSync(path, "utf8");
  const source = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const report = (node, message) => {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart());
    problems.push(`${path}:${line + 1} ${message}`);
  };
  const elements = elementsIn(source);
  const docs = path.startsWith(docSite);

  for (const element of elements)
    if (tagOf(element) === "form" && !has(element, "noValidate"))
      report(element, "a <form> without noValidate: say the error with FieldError");
  if (docs) continue;

  const labels = new Map();
  for (const element of elements)
    if (tagOf(element) === "Label" && attribute(element, "htmlFor"))
      labels.set(text(element, "htmlFor"), element);
  for (const element of elements) {
    if (!CONTROLS.test(tagOf(element))) continue;
    if (has(element, "noneLabel") && attribute(element, "aria-required")?.initializer === undefined)
      if (has(element, "aria-required"))
        report(element, "a field that offers an empty answer (noneLabel) is not required");
    const label = labels.get(text(element, "id"));
    if (!label) continue;
    const marked = has(label, "required");
    const announced = has(element, "aria-required") || has(element, "required");
    if (marked && !announced) report(element, "its label is required: add aria-required");
    if (!marked && announced) report(label, "its control is required: add required to the label");
  }

  // The account cards hide every mark only while all their fields carry one.
  if (path !== accountFields)
    for (const [index, element] of elements.entries()) {
      if (!LABELS.has(tagOf(element)) || !has(element, "required")) continue;
      const next = elements.findIndex(
        (child, position) =>
          position > index && (LABELS.has(tagOf(child)) || FIELDS.test(tagOf(child))),
      );
      if (alwaysFilled(elements.slice(index, next < 0 ? undefined : next)))
        report(element, "a select that always holds a value has no required mark");
    }

  const keys = requiredKeys(source);
  for (const element of elements) {
    if (tagOf(element) !== "FormField" || !ts.isJsxSelfClosingElement(element)) continue;
    const name = text(element, "name")?.replace(/^"|"$/g, "");
    if (!keys.has(name)) continue;
    const marks = elementsIn(element).filter((child) => LABELS.has(tagOf(child)));
    if (alwaysFilled(elementsIn(element))) continue;
    if (marks.length > 0 && !marks.some((child) => has(child, "required")))
      report(element, `the schema requires "${name}": add required to its label`);
  }

  walk(source, (node) => {
    if (!ts.isJsxElement(node) || tagOf(node.openingElement) !== "FieldError") return;
    const says = [...node.getText().matchAll(/\bt\(\s*"(\w+)"/g)].map((match) => match[1]);
    if (says.length === 0 || !says.every((key) => REQUIRED_TEXT.test(key))) return;
    for (let parent = node.parent; parent; parent = parent.parent) {
      if (!ts.isJsxElement(parent)) continue;
      const marks = elementsIn(parent).filter(
        (child) => LABELS.has(tagOf(child)) || tagOf(child) === "RequiredMark",
      );
      if (marks.length === 0) continue;
      if (!marks.some((child) => tagOf(child) === "RequiredMark" || has(child, "required")))
        report(node, "says an answer is missing, but its label is not marked required");
      return;
    }
  });

  for (const element of elements)
    if (
      tagOf(element) === "Textarea" &&
      attribute(element, "maxLength") &&
      !cellTextareas.includes(path)
    )
      report(element, "a limited text of several lines takes CharacterCount, not maxLength");
}

const catalogs = ["en", "es", "gl"].flatMap((language) =>
  ["web", "mobile"].map((app) => `packages/shared/locales/${language}/${app}.json`),
);
for (const path of catalogs) {
  for (const [key, value] of Object.entries(JSON.parse(readFileSync(path, "utf8"))))
    if (!key.startsWith("ds") && /\((?:optional|opcional)\)/i.test(value))
      problems.push(`${path} ${key}: only required fields are marked, drop "(optional)"`);
}

if (problems.length > 0) {
  console.error(`Form field rules (${problems.length}):\n${problems.join("\n")}`);
  process.exit(1);
}
console.log("Form fields: every form and required field follows the rules.");
