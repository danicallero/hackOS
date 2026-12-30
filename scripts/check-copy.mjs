#!/usr/bin/env node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, posix } from "node:path";
import ts from "typescript";
import { AI_TONE_RE } from "./ai-tone.mjs";

/**
 * Guards the copy rules TypeScript cannot see (docs/design/README.md § Copy and localization, #196, #459).
 * Cheap enough for `pnpm lint`: no typecheck needed.
 */

const LANGS = ["en", "es", "gl"];
const NAMESPACES = ["common", "web", "mobile", "email", "ios-permissions", "audit"];
const LOCALES_DIR = "packages/shared/locales";

const STORY_ID_RE = /\bH\d{1,3}(?:-H\d{1,3})?\b/;
const CAP_KEY_RE = /\b[a-z][a-z_]{2,}:[a-z][a-z_]{2,}\b/;

// UI text never joins parts with a middot: not in locale strings, not in source.
const MIDDOT = "\u00b7";
// The code says "enterprise"; people read "company". Identifiers and paths are not matched.
const ENTERPRISE_RE = /(?<![\w./:{-])enterprises?(?![\w/}]|[.:-]\w)/i;
// #966: a time is written "2 h 40 min": a space before the unit, and "min", never "m".
const GLUED_UNIT = "(?:h|min|m|s|d)(?![\\p{L}\\d_-])";
const GLUED_UNIT_RE = new RegExp(
  `(?:\\{\\w+\\}|\\d)${GLUED_UNIT}|\\{\\w*min\\w*\\} m(?!\\p{L})`,
  "iu",
);
const LEADING_UNIT_RE = new RegExp(`^${GLUED_UNIT}`, "u");
/** `${hours}h`, `{hours}h`; styles and the commands of an SVG path do need the unit glued on. */
function gluesUnit(node) {
  if (!LEADING_UNIT_RE.test(node.text)) return false;
  if (ts.isJsxText(node)) {
    const siblings = node.parent.children;
    return ts.isJsxExpression(siblings[siblings.indexOf(node) - 1] ?? node);
  }
  if (ts.isTemplateMiddle(node)) return node.text !== "h";
  if (!ts.isTemplateTail(node)) return false;
  const property = node.parent.parent.parent;
  return !(
    ts.isPropertyAssignment(property) && /^(?:--|animation|transition)/.test(property.name.text)
  );
}
/** The Writing page quotes what to avoid. */
const AI_TONE_EXAMPLES = /^dsWriteAi\w+Dont$/;
const SQL_RE = /\b(?:SELECT|FROM|JOIN|INSERT|UPDATE|DELETE|WHERE|WITH|AND|ON)\b/;
/** The API reference describes fields such as `enterpriseId` to developers. */
function isApiReference(file, node) {
  let parent = node.parent;
  while (
    ts.isBinaryExpression(parent) ||
    ts.isConditionalExpression(parent) ||
    ts.isTemplateExpression(parent) ||
    ts.isTemplateSpan(parent)
  )
    parent = parent.parent;
  return (
    file === "apps/api/src/lib/openapi.ts" ||
    (file.startsWith("apps/api/") &&
      ((ts.isPropertyAssignment(parent) && /^(?:description|summary)$/.test(parent.name.text)) ||
        (ts.isCallExpression(parent) && parent.expression.name?.text === "describe")))
  );
}
const COPY_ROOTS = ["apps/web/src", "apps/mobile", "apps/api/src", "packages/shared/src"];
// docs/design/ui-standard.md §3: empty values are blank. The design-system reference tables and the
// fixed metric slots of native Live Activities and widgets are not values in a screen.
const DASH_EXEMPT = [
  "apps/web/src/app/(public)/design-system/",
  "apps/mobile/widgets/",
  "apps/mobile/lib/live-activities/",
];
/** An em dash on its own, or an en dash used as a fallback; an en dash between two times is a range. */
function isDashPlaceholder(node) {
  // A spaced dash inside a template joins two parts; only the dash alone stands for a value.
  const text = ts.isJsxText(node) ? node.text.trim() : node.text;
  if (text === "\u2014") return true;
  if (text !== "\u2013") return false;
  const parent = node.parent;
  return (
    ts.isConditionalExpression(parent) ||
    (ts.isBinaryExpression(parent) &&
      [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken].includes(
        parent.operatorToken.kind,
      ))
  );
}

// Focused guards for the audited UI surfaces (H55). This is intentionally
// small and evidence-based: broad JSX-literal matching would flag technical
// values, test fixtures, and product names as copy. New user-facing variants
// on these surfaces should go through the locale resource files.
const RAW_COPY_GUARDS = [
  {
    file: "apps/web/src/components/forms/questionnaire-builder.tsx",
    pattern: /placeholder\s*=\s*["']innovation["']/,
    message: "the field-key example must use i18n",
  },
  {
    file: "apps/web/src/app/(app)/settings/libraries/universities-manager.tsx",
    pattern: /placeholder\s*=\s*["']Universidade de Santiago de Compostela["']/,
    message: "the university example must use i18n",
  },
  {
    // H22, H24
    file: "apps/web/src/app/(app)/logistics/presence/page.tsx",
    pattern: /<SelectItem value=["'](?:qr|nfc)["']>\s*(?:QR|NFC)\s*<\//,
    message: "scanner method labels must use i18n",
  },
  {
    file: "apps/web/src/app/(app)/users/[id]/page.tsx",
    pattern: /(?:label\s*=\s*["']DNI["']|<FormLabel>DNI<\/)/,
    message: "identity labels must use i18n",
  },
];

// Short/technical strings that are legitimately identical across locales
// (product name, punctuation-only, numeric placeholders, URLs, etc.).
function isPlausiblyUntranslated(a, b, minLen) {
  if (a.length < minLen) return false;
  if (a !== b) return false;
  if (/^[\d\s.,:;!?%€$#{}()\-–—/]*$/.test(a)) return false;
  if (/^https?:\/\//.test(a)) return false;
  if (/\{\{?[a-zA-Z]+\}?\}/.test(a) && a.replace(/\{\{?[a-zA-Z]+\}?\}/g, "").trim().length < minLen)
    return false;
  return true;
}

function flatten(obj, prefix = "") {
  const out = {};
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") {
      out[path] = value;
    } else if (value && typeof value === "object") {
      Object.assign(out, flatten(value, path));
    }
  }
  return out;
}

// Fields for the value that replaces another, not actions.
const NEW_VALUE_KEYS = new Set([
  "changePrimaryEmailLabel",
  "dsPartNewTab",
  "moveToDateLabel",
  "newPassword",
  "scannerFieldNewBadge",
  "shareResetPassword",
]);
const failures = [];
const namespaceKeys = {};
const namespaceTexts = {};

for (const ns of NAMESPACES) {
  const flattened = {};
  for (const lang of LANGS) {
    const file = `${LOCALES_DIR}/${lang}/${ns}.json`;
    flattened[lang] = flatten(JSON.parse(readFileSync(file, "utf8")));
  }

  const allKeys = new Set(LANGS.flatMap((lang) => Object.keys(flattened[lang])));
  namespaceKeys[ns] = allKeys;
  namespaceTexts[ns] = flattened;
  for (const key of allKeys) {
    const missing = LANGS.filter((lang) => !(key in flattened[lang]));
    if (missing.length > 0) {
      failures.push(`${ns}/${key}: missing locale(s): ${missing.join(", ")}`);
      continue;
    }

    const values = Object.fromEntries(LANGS.map((lang) => [lang, flattened[lang][key]]));
    for (const [locale, text] of Object.entries(values)) {
      if (text.includes(MIDDOT)) {
        failures.push(`${ns}/${key}.${locale} joins text with a middot: ${JSON.stringify(text)}`);
      }
      if (GLUED_UNIT_RE.test(text)) {
        failures.push(
          `${ns}/${key}.${locale} glues a unit to its number; write "2 h 40 min": ${JSON.stringify(text)}`,
        );
      }
      if (ENTERPRISE_RE.test(text)) {
        failures.push(
          `${ns}/${key}.${locale} says "enterprise"; write company: ${JSON.stringify(text)}`,
        );
      }
      if (AI_TONE_RE.test(text) && !AI_TONE_EXAMPLES.test(key)) {
        failures.push(`${ns}/${key}.${locale} sounds generated: ${JSON.stringify(text)}`);
      }
      if (STORY_ID_RE.test(text)) {
        failures.push(`${ns}/${key}.${locale} leaks a story identifier: ${JSON.stringify(text)}`);
      }
      if (CAP_KEY_RE.test(text)) {
        failures.push(`${ns}/${key}.${locale} leaks a raw capability key: ${JSON.stringify(text)}`);
      }
    }

    if (/^(Search|Find|Filter)\b.*(…|\.{3})$/.test(values.en)) {
      failures.push(`${ns}/${key}: a search ends in an ellipsis: ${JSON.stringify(values.en)}`);
    }
    if (/^New \w+( \w+)?$/.test(values.en) && !NEW_VALUE_KEYS.has(key)) {
      failures.push(
        `${ns}/${key}: an action that makes something starts with "Create": ${JSON.stringify(values.en)}`,
      );
    }

    if (isPlausiblyUntranslated(values.en, values.es, 15)) {
      failures.push(
        `${ns}/${key}: es matches en verbatim (looks untranslated): ${JSON.stringify(values.en)}`,
      );
    }
    if (isPlausiblyUntranslated(values.en, values.gl, 15)) {
      failures.push(
        `${ns}/${key}: gl matches en verbatim (looks untranslated): ${JSON.stringify(values.en)}`,
      );
    }
  }
}

// Cross-check t("...") call sites against the resolved namespace-fallback
// chain per app: web -> common for apps/web, mobile -> common for
// apps/mobile (see apps/web/src/lib/i18n.ts and apps/mobile/lib/i18n.tsx).
// Catches typos/wrong-namespace keys that pass the internal-consistency
// check above but only fail at runtime as a raw key literal (#459).
const SKIP_DIRS = new Set(["node_modules", ".next", ".expo", "dist", "build", ".turbo"]);
const SOURCE_EXTS = new Set([".ts", ".tsx"]);

function walk(dir, out = []) {
  const entries = readdirSync(dir);
  for (const entry of entries) {
    // A test coverage report sits next to package.json; elsewhere "coverage" is a page.
    if (SKIP_DIRS.has(entry) || (entry === "coverage" && entries.includes("package.json")))
      continue;
    const path = posix.join(dir, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path, out);
    else if (SOURCE_EXTS.has(extname(entry))) out.push(path);
  }
  return out;
}

function skipString(src, i, quote) {
  i++;
  while (i < src.length) {
    if (src[i] === "\\") {
      i += 2;
      continue;
    }
    if (src[i] === quote) return i + 1;
    i++;
  }
  return i;
}

function findTCalls(src) {
  const calls = [];
  const re = /\bt\(/g;
  let m = re.exec(src);
  while (m) {
    const start = re.lastIndex;
    let depth = 1;
    let i = start;
    while (i < src.length && depth > 0) {
      const c = src[i];
      if (c === "(") depth++;
      else if (c === ")") depth--;
      else if (c === '"' || c === "'" || c === "`") {
        i = skipString(src, i, c);
        continue;
      }
      i++;
    }
    calls.push({
      argsText: src.slice(start, i - 1),
      line: src.slice(0, m.index).split("\n").length,
    });
    m = re.exec(src);
  }
  return calls;
}

const COMPARISON_OPS = ["===", "!==", "==", "!="];

/**
 * Static string-literal keys a t(...) call could resolve to at its first
 * argument position: the whole argument, or a top-level ternary/`??`
 * branch. Skips: everything past the first top-level comma (values-object
 * literals aren't keys), anything nested inside another call/array/object
 * (e.g. an options bag or a `.slice("...")` argument), literals adjacent to
 * an equality operator (a ternary *condition*, not a branch), and template
 * literals with interpolation (can't be resolved statically).
 */
function firstArgLiteralKeys(argsText) {
  let depth = 0;
  let firstArgEnd = argsText.length;
  let i = 0;
  while (i < argsText.length) {
    const c = argsText[i];
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth--;
    else if (c === '"' || c === "'" || c === "`") {
      // Jump past the whole literal so commas inside strings are not top-level.
      i = skipString(argsText, i, c);
      continue;
    } else if (c === "," && depth === 0) {
      firstArgEnd = i;
      break;
    }
    i++;
  }
  const firstArg = argsText.slice(0, firstArgEnd);

  const keys = [];
  depth = 0;
  i = 0;
  while (i < firstArg.length) {
    const c = firstArg[i];
    if (c === "(" || c === "[" || c === "{") {
      depth++;
      i++;
    } else if (c === ")" || c === "]" || c === "}") {
      depth--;
      i++;
    } else if (c === '"' || c === "'" || c === "`") {
      const end = skipString(firstArg, i, c);
      if (depth === 0) {
        const before = firstArg.slice(0, i).trimEnd();
        const after = firstArg.slice(end).trimStart();
        const isComparison =
          COMPARISON_OPS.some((op) => before.endsWith(op)) ||
          COMPARISON_OPS.some((op) => after.startsWith(op));
        const isTemplate = c === "`";
        const value = firstArg.slice(i + 1, end - 1);
        if (!isComparison && !(isTemplate && value.includes("${")) && value.length > 0) {
          keys.push(value);
        }
      }
      i = end;
    } else {
      i++;
    }
  }
  return keys;
}

const CALL_SITE_SOURCES = [
  { dir: "apps/web/src", resolvable: new Set([...namespaceKeys.web, ...namespaceKeys.common]) },
  { dir: "apps/mobile", resolvable: new Set([...namespaceKeys.mobile, ...namespaceKeys.common]) },
];

for (const { dir, resolvable } of CALL_SITE_SOURCES) {
  for (const file of walk(dir)) {
    const src = readFileSync(file, "utf8");
    for (const { argsText, line } of findTCalls(src)) {
      for (const key of firstArgLiteralKeys(argsText)) {
        if (!resolvable.has(key)) {
          failures.push(
            `${file}:${line}: t("${key}") does not resolve to any known translation key`,
          );
        }
      }
    }
  }
}

// A key no source names is never shown. Keys are looked up whole, so a key built from parts needs its
// names listed below or in a typed table; `_one` and `_other` are picked by i18next from the count.
const KEY_READERS = {
  mobile: ["apps/mobile", "packages/shared/src"],
  web: ["apps/web/src", "packages/shared/src", "apps/api/src/modules/identity/templates.ts"],
  common: ["apps/web/src", "apps/mobile", "apps/api/src", "packages/shared/src"],
};
/** A text can quote another with `$t(key)`: a shared text then says each app's own name for a place. */
const NESTED_KEYS = new Set();
for (const ns of ["common", "web", "mobile"]) {
  const readers = ns === "common" ? ["web", "mobile"] : [ns];
  for (const lang of LANGS) {
    for (const [key, text] of Object.entries(namespaceTexts[ns][lang])) {
      for (const [, nested] of text.matchAll(/\$t\((\w+)\)/g)) {
        NESTED_KEYS.add(nested);
        for (const app of readers) {
          if (!namespaceKeys[app].has(nested) && !namespaceKeys.common.has(nested))
            failures.push(`${ns}/${key}.${lang} quotes "${nested}", which ${app} does not have`);
        }
      }
    }
  }
}
const BUILT_KEYS = /^(kind|type)[A-Z]|^apiError_|^campaign[A-Za-z]+_/;
for (const [ns, roots] of Object.entries(KEY_READERS)) {
  const words = new Set();
  for (const root of roots) {
    for (const file of statSync(root).isDirectory() ? walk(root) : [root]) {
      if (/\.test\.|\/test\//.test(file)) continue;
      for (const [word] of readFileSync(file, "utf8").matchAll(/\w+/g)) words.add(word);
    }
  }
  for (const key of NESTED_KEYS) words.add(key);
  for (const key of namespaceKeys[ns]) {
    if (BUILT_KEYS.test(key) || words.has(key) || words.has(key.replace(/_(one|other)$/, "")))
      continue;
    failures.push(`${ns}/${key}: no source uses it`);
  }
}

// The same key with the same text in web and mobile is one text: it belongs in common.
for (const key of namespaceKeys.web) {
  if (!namespaceKeys.mobile.has(key)) continue;
  if (LANGS.every((lang) => namespaceTexts.web[lang][key] === namespaceTexts.mobile[lang][key])) {
    failures.push(`${key}: same text in web and mobile; move it to common`);
  }
}

// Schedule/activity categories (H26, H48, H51) live in one registry,
// packages/shared/src/activity-kinds.ts, and their labels are looked up with
// *derived* keys (`type<Pascal>` in common, `kind<Pascal>` in web), which the
// static t("...") scan above can't see. This is the net that keeps adding a
// category honest: the three locales must exist before the category ships.
const KIND_REGISTRY = "packages/shared/src/activity-kinds.ts";
const registrySrc = readFileSync(KIND_REGISTRY, "utf8");
const registryBody = registrySrc.slice(
  registrySrc.indexOf("const KINDS = {"),
  registrySrc.indexOf("} as const satisfies"),
);
const kinds = [...registryBody.matchAll(/^\s{2}([a-zA-Z][a-zA-Z0-9_]*):\s*\{/gm)].map((m) => m[1]);
if (kinds.length === 0) {
  failures.push(`${KIND_REGISTRY}: could not read any activity kinds. Did the registry move?`);
}
for (const kind of kinds) {
  const pascal = kind.charAt(0).toUpperCase() + kind.slice(1);
  for (const [ns, key] of [
    ["common", `type${pascal}`],
    ["web", `kind${pascal}`],
  ]) {
    if (!namespaceKeys[ns].has(key)) {
      failures.push(
        `${KIND_REGISTRY}: activity kind "${kind}" has no ${ns}/${key} translation ` +
          `(every category needs a singular common/type* and a plural web/kind* label)`,
      );
    }
  }
}

for (const guard of RAW_COPY_GUARDS) {
  const src = readFileSync(guard.file, "utf8");
  if (guard.pattern.test(src)) {
    failures.push(`${guard.file}: ${guard.message}`);
  }
}

for (const dir of COPY_ROOTS) {
  for (const file of walk(dir)) {
    if (/\.test\.|\/test\//.test(file)) continue;
    const src = readFileSync(file, "utf8");
    const source = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true);
    const visit = (node) => {
      const literal =
        ts.isStringLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node) ||
        ts.isJsxText(node);
      if (literal) {
        const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
        if (node.text.includes(MIDDOT) || node.text.includes("&middot;")) {
          failures.push(`${file}:${line}: joins text with a middot; use commas or layout`);
        }
        if (gluesUnit(node)) {
          failures.push(`${file}:${line}: glues a unit to its number; write "2 h 40 min"`);
        }
        if (
          ENTERPRISE_RE.test(node.text) &&
          (/\S\s+\S/.test(node.text) || ts.isJsxText(node)) &&
          !SQL_RE.test(node.text) &&
          !isApiReference(file, node)
        ) {
          failures.push(`${file}:${line}: visible text says "enterprise"; write company`);
        }
        if (!DASH_EXEMPT.some((path) => file.startsWith(path)) && isDashPlaceholder(node)) {
          failures.push(`${file}:${line}: empty values are blank, never a dash`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
}

if (failures.length > 0) {
  console.error(`check-copy: ${failures.length} issue(s) found\n`);
  for (const f of failures) console.error(`  - ${f}`);
  console.error(
    "\nSee docs/design/README.md § Copy and localization and CLAUDE.md's Non-negotiable conventions.\n" +
      "Story identifiers and capability keys belong in code comments, never in user-facing copy.\n" +
      "Every changed i18n key needs real Spanish, Galician, and English text (not a copy of another locale).",
  );
  process.exit(1);
}

console.log(
  "check-copy: all i18n entries have es/gl/en and no leaked story IDs or capability keys.",
);
