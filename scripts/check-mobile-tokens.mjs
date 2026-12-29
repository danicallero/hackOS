// Design-token ratchet for apps/mobile (H55, H59): raw colors, font sizes, line heights,
// off-scale spacing, radii, layers and elevation may not grow past the per-file baseline in
// scripts/mobile-token-baseline.json. Migrating a file to `@/theme` lowers its
// count; run with --update to record the lower numbers. docs/design/mobile.md.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const root = new URL("../apps/mobile/", import.meta.url).pathname;
const baselinePath = new URL("./mobile-token-baseline.json", import.meta.url).pathname;
const rules = {
  hex: /["']#[0-9a-fA-F]{3,8}["']/g,
  fontWeight: /fontWeight:\s*["'](?:800|900)["']/g,
  radius: /[rR]adius: \d/g,
  // A step of the ladder, or a condition that starts with one.
  zIndex: /zIndex:(?!\s*zIndex\.|[^,\n]*\?\s*zIndex\.)/g,
  elevation: /\belevation:/g,
  rgba: /\brgba\(/g,
};

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (/\.tsx?$/.test(name) && !/\.test\./.test(name)) yield path;
  }
}

const tokens = readFileSync(join(root, "theme/tokens.ts"), "utf8");
const scale = new Set([
  0,
  ...[...tokens.match(/export const space = \{([^}]*)\}/)[1].matchAll(/: (\d+)/g)].map(
    (m) => +m[1],
  ),
]);

const SPACING =
  /^(padding|margin)(Top|Bottom|Left|Right|Horizontal|Vertical|Start|End)?$|^(gap|rowGap|columnGap)$/;
const ADDITIVE = new Set([ts.SyntaxKind.PlusToken, ts.SyntaxKind.MinusToken]);

// The literals a value can turn out to be, or is shifted by. Factors are not sizes.
function literals(node) {
  if (!node) return [];
  if (ts.isNumericLiteral(node)) return [Number(node.text)];
  if (ts.isParenthesizedExpression(node) || ts.isJsxExpression(node)) {
    return literals(node.expression);
  }
  if (ts.isPrefixUnaryExpression(node)) return literals(node.operand);
  if (ts.isConditionalExpression(node)) {
    return [...literals(node.whenTrue), ...literals(node.whenFalse)];
  }
  if (ts.isBinaryExpression(node) && ADDITIVE.has(node.operatorToken.kind)) {
    return [...literals(node.left), ...literals(node.right)];
  }
  return [];
}

// Inspect branches as well as plain values (#1165). Geometry-derived avatar
// initials (size * ratio) are not text-style literals.
function styleCounts(text, file) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const count = { fontSize: 0, lineHeight: 0, spacing: 0 };
  function visit(node) {
    if (ts.isPropertyAssignment(node) || ts.isJsxAttribute(node)) {
      const name = node.name.getText(source).replace(/["']/g, "");
      const values = literals(node.initializer);
      if ((name === "fontSize" || name === "lineHeight") && values.length) count[name]++;
      if (SPACING.test(name) && values.some((value) => !scale.has(value))) count.spacing++;
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return count;
}

// The wallet pass prints the holder's name in capitals, as the pass of the phone does (H28).
const CAPITALS = new Set(["components/wallet-immersive.tsx"]);
const failures = [];

const counts = {};
for (const dir of ["app", "components", "lib"]) {
  for (const file of walk(join(root, dir))) {
    const text = readFileSync(file, "utf8");
    if (/textTransform: "uppercase"/.test(text) && !CAPITALS.has(relative(root, file)))
      failures.push(
        `${relative(root, file)}: text in capitals (docs/design/README.md § Shared rules)`,
      );
    const entry = Object.fromEntries(
      Object.entries(rules).map(([key, re]) => [key, (text.match(re) ?? []).length]),
    );
    Object.assign(entry, styleCounts(text, file));
    if (Object.values(entry).some(Boolean)) counts[relative(root, file)] = entry;
  }
}

if (process.argv.includes("--update")) {
  writeFileSync(baselinePath, `${JSON.stringify(counts, null, 2)}\n`);
  console.log(`Baseline written for ${Object.keys(counts).length} files.`);
  process.exit(0);
}

const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
for (const [file, entry] of Object.entries(counts)) {
  for (const key of Object.keys(entry)) {
    const allowed = baseline[file]?.[key] ?? 0;
    if (entry[key] > allowed) {
      failures.push(`${file}: ${entry[key]} raw ${key} (baseline ${allowed})`);
    }
  }
}
if (failures.length) {
  console.error(
    `Raw design values in apps/mobile; use @/theme tokens (docs/design/mobile.md):\n${failures.join("\n")}`,
  );
  process.exit(1);
}
console.log("Mobile design tokens: no new raw values.");
