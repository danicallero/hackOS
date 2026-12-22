// Fails on any block SonarCloud would count as duplicated, before the change reaches it. It follows
// Sonar's own algorithm: string literals are equal, imports are ignored, runs of identical lines
// count once, and a block is 10 lines and 100 tokens or more.
// `node scripts/check-duplication.mjs apps/web e2e` reports only pairs touching those paths.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const MIN_LINES = 10;
const MIN_TOKENS = 100;
const root = new URL("..", import.meta.url).pathname;
const filters = process.argv.slice(2);

const files = execFileSync(
  "git",
  ["ls-files", "-co", "--exclude-standard", "*.ts", "*.tsx", "*.js", "*.jsx", "*.mjs", "*.cjs"],
  { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
)
  .split("\n")
  .filter((file) => file && existsSync(join(root, file)));

function scriptKind(file) {
  if (file.endsWith("x")) return ts.ScriptKind.TSX;
  return file.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.JSX;
}

/** Token lines of a file: text, first and last source line, and token positions. */
function tokenLines(file) {
  const source = readFileSync(join(root, file), "utf8");
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, false, scriptKind(file));
  const lineAt = (position) => tree.getLineAndCharacterOfPosition(position).line + 1;
  const lines = [];
  let count = 0;

  function push(text, start, end) {
    const line = lineAt(start);
    let current = lines.at(-1);
    if (current?.start !== line) {
      current = { text: "", start: line, end: line, first: count, last: count };
      lines.push(current);
    }
    current.text += `${text}\u0000`;
    current.end = lineAt(end - 1);
    current.last = count++;
  }

  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isJSDoc(node)) return;
    const children = node.getChildren(tree);
    if (children.length > 0) {
      children.forEach(visit);
      return;
    }
    const start = node.getStart(tree);
    const raw = source.slice(start, node.end);
    const text = raw.trim();
    if (!text) return;
    const isLiteral = ts.isStringLiteral(node) || text.startsWith("`");
    push(isLiteral ? "LITERAL" : text, start + raw.indexOf(text), node.end);
  }

  visit(tree);
  return lines.filter(
    (line, index) => line.text !== lines[index - 1]?.text || line.text !== lines[index + 1]?.text,
  );
}

const sources = files.map((file) => ({ file, lines: tokenLines(file) }));
const blocks = new Map();
for (const source of sources) {
  for (let at = 0; at + MIN_LINES <= source.lines.length; at++) {
    const key = source.lines
      .slice(at, at + MIN_LINES)
      .map((line) => line.text)
      .join("\n");
    const places = blocks.get(key);
    if (places) places.push({ source, at });
    else blocks.set(key, [{ source, at }]);
  }
}

function matchLength(a, b) {
  let length = 0;
  for (;;) {
    const left = a.source.lines[a.at + length];
    const right = b.source.lines[b.at + length];
    if (!left || left.text !== right?.text) return length;
    length++;
  }
}

function describe({ source, at }, length) {
  const first = source.lines[at];
  const last = source.lines[at + length - 1];
  return {
    tokens: last.last - first.first + 1,
    where: `${source.file}:${first.start}-${last.end}`,
  };
}

function comparePair(a, b) {
  const previous = a.source.lines[a.at - 1]?.text;
  if (previous !== undefined && previous === b.source.lines[b.at - 1]?.text) return null;
  const length = matchLength(a, b);
  const left = describe(a, length);
  const right = describe(b, length);
  if (Math.max(left.tokens, right.tokens) < MIN_TOKENS) return null;
  return `${left.where}  =  ${right.where}`;
}

const duplicates = [];
for (const places of blocks.values()) {
  places.forEach((a, index) => {
    for (const b of places.slice(index + 1)) {
      const pair = comparePair(a, b);
      if (pair && (!filters.length || filters.some((path) => pair.includes(path)))) {
        duplicates.push(pair);
      }
    }
  });
}

if (duplicates.length > 0) {
  console.error(
    `Duplicated code (${duplicates.length}); share it instead of repeating it:\n${duplicates.sort().join("\n")}`,
  );
  process.exit(1);
}
console.log(`No duplicated code in ${files.length} files.`);
