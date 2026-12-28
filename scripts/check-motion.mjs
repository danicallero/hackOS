#!/usr/bin/env node
// docs/design/ui-standard.md §5: every time and curve is a token, and code animates through `lib/motion.ts`.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const root = "apps/web/src";
const tokens = `${root}/styles/theme.css`;
const helper = `${root}/lib/motion.ts`;
/** Characters act at their own pace. Everything else in the interface keeps the shared one. */
const drawings = new Set([
  `${root}/styles/drawings.css`,
  `${root}/styles/auth-cast.css`,
  `${root}/components/auth/footer-mascot.tsx`,
  `${root}/hooks/use-drawing-motion.ts`,
]);
/** What truly changes size, or has nothing beside it to push. */
const resizes = new Set([
  `${root}/components/ui/sidebar.tsx`,
  `${root}/components/applications/review-modal.tsx`,
  `${root}/components/applications/review-file-docking.tsx`,
  `${root}/app/(app)/judging/demo/judging-tour.tsx`,
  `${root}/app/(app)/schedule/schedule-calendar.tsx`,
]);
const venue = `${root}/app/(public)/tv/`;
const libraries =
  /^(?:motion|framer-motion|gsap|animejs|popmotion|@formkit\/auto-animate|@react-spring\/.+|react-spring|react-transition-group)(?:\/|$)/;

const TIME = "time written by hand (a --motion-* token, or --tv-motion-* on a venue screen)";
const CURVE =
  "curve written by hand (--ease-fade for opacity and colour, --ease-move for the rest)";
const ALL = "transition of every property (name the ones that change)";
const RAW = "element.animate() (animate() from @/lib/motion, which asks for a time and a curve)";
const LIBRARY = "animation library (CSS transitions, or animate() from @/lib/motion)";
const KEYFRAME =
  "keyframe entrance, which jumps if it is cut short (a transition with @starting-style)";
const STILL = "keyframes without a still version (motion-safe:, or motion-reduce:animate-none)";
const LAYOUT =
  "animated size or position, which lays the page out on every frame (translate or scale)";

const curve = /cubic-bezier\(|(?<![\w-])(?:linear\(|ease(?:-in|-out|-in-out)?(?![\w-]))/;
/** A loop lasts as long as the wait, so it has no duration to share. */
const loops = /(?<![\w-])infinite(?![\w-])/;

function valueProblems(value) {
  if (loops.test(value)) return [];
  const times = [...value.matchAll(/(?<![\w.#-])(\d+(?:\.\d+)?|\.\d+)(ms|s)(?![\w-])/g)];
  return [
    // A hundredth of a millisecond is how CSS says "now" and still fires its end event.
    times.some(([, amount, unit]) => Number(amount) * (unit === "s" ? 1000 : 1) > 0.01) && TIME,
    curve.test(value) && CURVE,
  ].filter(Boolean);
}

export function cssProblems(file, text) {
  if (file === tokens || drawings.has(file)) return [];
  const css = text.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
  const found = [];
  for (const match of css.matchAll(
    /(?<![\w-])(--[\w-]+|transition(?:-[a-z]+)*|animation(?:-[a-z]+)*)\s*:([^;{}]+)/g,
  )) {
    const [, property, value] = match;
    // Shows the page when the language never loads; nothing moves.
    if (value.includes("locale-visibility-failsafe")) continue;
    const line = css.slice(0, match.index).split("\n").length;
    const problems = valueProblems(value);
    if (/^transition(?:-property)?$/.test(property) && /(?<![\w-])all(?![\w-])/.test(value))
      problems.push(ALL);
    for (const problem of problems) found.push(`${file}:${line}: ${problem}`);
  }
  return found;
}

const layoutProperty = /^(?:width|height|top|left|right|bottom|inset|margin|padding)[\w-]*$/;

const animatesLayout = (name) =>
  name.startsWith("transition-[") &&
  name.endsWith("]") &&
  name
    .slice("transition-[".length, -1)
    .split(/[,_]/)
    .some((property) => layoutProperty.test(property));

function classProblems(file, text, styled) {
  const still = /motion-reduce:animate-none/.test(text);
  return text.split(/\s+/).flatMap((token) => {
    const name = token.replace(/^(?:(?:[\w@/*-]|\[[^\]]*\]|\([^)]*\))+:)+/, "");
    if (/^(?:duration|delay)-(?:[1-9]|\[)/.test(name)) return [TIME];
    if (/^ease-(?:(?:in|out|in-out|linear)$|\[)/.test(name)) return [CURVE];
    if (name === "transition-all" || (styled && name === "transition")) return [ALL];
    if (/^animate-(?:in|out|bounce|ping)$/.test(name)) return [KEYFRAME];
    if (animatesLayout(name) && !resizes.has(file) && !file.startsWith(venue)) return [LAYOUT];
    if (!/^animate-(?!none$)[\w[(-]/.test(name) || !styled) return [];
    const problems = /^animate-\[/.test(name) ? valueProblems(name.replaceAll("_", " ")) : [];
    return still || token.includes("motion-safe:") ? problems : [...problems, STILL];
  });
}

export function codeProblems(file, text) {
  if (file === helper) return [];
  const drawing = drawings.has(file);
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found = [];
  const report = (node, problem) =>
    found.push(
      `${file}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}: ${problem}`,
    );
  (function visit(node, styled) {
    if (ts.isImportDeclaration(node) && libraries.test(node.moduleSpecifier.text))
      report(node, LIBRARY);
    if (
      !drawing &&
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "animate"
    )
      report(node.expression.name, RAW);
    if (
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddleOrTemplateTail(node)
    ) {
      const problems = classProblems(file, node.text, styled);
      if (!drawing && /cubic-bezier\(/.test(node.text)) problems.push(CURVE);
      for (const problem of new Set(problems)) report(node, problem);
    }
    const inside =
      styled ||
      (ts.isJsxAttribute(node) && /className$/i.test(node.name.getText(source))) ||
      (ts.isCallExpression(node) && /^(?:cn|cva)$/.test(node.expression.getText(source)));
    ts.forEachChild(node, (child) => visit(child, inside));
  })(source, false);
  return found;
}

function check() {
  const found = [];
  for (const name of readdirSync(root, { recursive: true })) {
    const file = join(root, name);
    if (file.endsWith(".css")) found.push(...cssProblems(file, readFileSync(file, "utf8")));
    else if (/(?<!\.test|\.d)\.tsx?$/.test(file))
      found.push(...codeProblems(file, readFileSync(file, "utf8")));
  }
  for (const entry of found.sort((a, b) => a.localeCompare(b))) console.error(entry);
  if (found.length) process.exitCode = 1;
  else console.log("Motion guard passed.");
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) check();
