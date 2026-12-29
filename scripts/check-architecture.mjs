import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SKIPPED_DIRECTORIES = new Set([
  "node_modules",
  "dist",
  ".next",
  ".expo",
  "ios",
  "android",
  "test",
]);

const PLATFORM_SUFFIXES = ["", ".ios", ".android", ".native", ".web"];

const modules = (...names) => names.map((name) => `src/modules/${name}`);

const SCOPES = {
  api: {
    root: "apps/api",
    layersLowestFirst: {
      runtime: ["src/runtime"],
      platform: ["src/db", "src/lib"],
      foundations: modules("access", "form-libraries", "github", "sponsor-access", "telemetry"),
      services: modules("identity", "notifications", "translations", "wallet"),
      domains: modules(
        "account-removal",
        "applications",
        "brand",
        "challenges",
        "directory",
        "helpdesk",
        "logistics",
        "projects",
        "queue",
        "realtime",
        "rsvps",
        "sponsors",
      ),
      journeys: modules(
        "account",
        "campaigns",
        "certificates",
        "diary",
        "exports",
        "live-activities",
        "onboarding",
        "reminders",
        "reports",
        "statistics",
      ),
      administration: modules("editions", "event", "translation-review"),
    },
    parentOfLayeredFolders: "src/modules",
    parentsOfAcyclicFolders: ["src", "src/modules"],
  },
  web: {
    root: "apps/web",
    alias: "src",
    layersLowestFirst: {
      lib: ["src/lib"],
      hooks: ["src/hooks"],
      components: ["src/components"],
      app: ["src/app"],
    },
    parentsOfAcyclicFolders: ["src", "src/components", "src/app/(app)"],
  },
  mobile: {
    root: "apps/mobile",
    alias: "",
    layersLowestFirst: {
      theme: ["theme"],
      lib: ["lib"],
      components: ["components"],
      app: ["app"],
    },
    parentsOfAcyclicFolders: [""],
  },
  shared: {
    root: "packages/shared",
    packageName: "@hackos/shared",
    layersLowestFirst: {},
    parentsOfAcyclicFolders: [],
  },
};

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return SKIPPED_DIRECTORIES.has(entry.name) ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.(d|test|spec)\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function resolveImport(from, specifier, scope) {
  let base;
  if (specifier.startsWith(".")) base = resolve(dirname(from), specifier);
  else if (scope.alias !== undefined && specifier.startsWith("@/"))
    base = join(ROOT, scope.root, scope.alias, specifier.slice(2));
  else if (scope.packageName && specifier.startsWith(`${scope.packageName}/`))
    base = join(ROOT, scope.root, "src", specifier.slice(scope.packageName.length + 1));
  else return [];
  const stem = base.replace(/\.js$/, "");
  const candidates = [
    base,
    ...PLATFORM_SUFFIXES.flatMap((suffix) => [`${stem}${suffix}.ts`, `${stem}${suffix}.tsx`]),
    join(stem, "index.ts"),
    join(stem, "index.tsx"),
  ];
  return candidates.filter((path) => existsSync(path) && statSync(path).isFile());
}

function importSpecifiers(file) {
  const specifiers = [];
  const add = (node) => {
    if (node && ts.isStringLiteralLike(node)) specifiers.push(node.text);
  };
  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) add(node.moduleSpecifier);
    else if (ts.isImportTypeNode(node)) add(node.argument.literal);
    else if (ts.isExternalModuleReference(node)) add(node.expression);
    else if (ts.isCallExpression(node)) {
      const { expression } = node;
      const loadsModule =
        expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(expression) && expression.text === "require");
      if (loadsModule) add(node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest));
  return specifiers;
}

/**
 * Node wants an extension on a relative import, and Turbopack and Metro do not find `.js` for a
 * `.ts` file. Only the package's own name resolves in all of them; `import type` leaves no import.
 */
function relativeValueImports(scope) {
  const root = join(ROOT, scope.root);
  return sourceFiles(root).flatMap((file) =>
    ts
      .createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest)
      .statements.filter(
        (node) =>
          (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) ||
          (ts.isExportDeclaration(node) && !node.isTypeOnly),
      )
      .map((node) => node.moduleSpecifier?.text ?? "")
      .filter((specifier) => specifier.startsWith(".") && !specifier.endsWith(".json"))
      .map((specifier) => {
        const module = specifier.replace(/^\.\//, "").replace(/\.[jt]s$/, "");
        return `import by package name: ${relative(root, file)} -> ${specifier}, use ${scope.packageName}/${module}`;
      }),
  );
}

function importGraph(scope) {
  const root = join(ROOT, scope.root);
  const graph = new Map();
  for (const file of sourceFiles(root)) {
    const targets = importSpecifiers(file)
      .flatMap((specifier) => resolveImport(file, specifier, scope))
      .filter((target) => target !== file && /\.tsx?$/.test(target))
      .map((target) => relative(root, target));
    graph.set(relative(root, file), new Set(targets));
  }
  return graph;
}

function cycles(graph) {
  const order = new Map();
  const low = new Map();
  const stack = [];
  const found = [];
  const visit = (node) => {
    order.set(node, order.size);
    low.set(node, order.get(node));
    stack.push(node);
    for (const next of graph.get(node) ?? []) {
      if (!order.has(next)) {
        visit(next);
        low.set(node, Math.min(low.get(node), low.get(next)));
      } else if (stack.includes(next)) {
        low.set(node, Math.min(low.get(node), order.get(next)));
      }
    }
    if (low.get(node) !== order.get(node)) return;
    const component = stack.splice(stack.indexOf(node));
    if (component.length > 1) found.push(component.sort((a, b) => a.localeCompare(b)));
  };
  for (const node of graph.keys()) if (!order.has(node)) visit(node);
  return found;
}

function siblingFolder(file, parent) {
  const prefix = parent ? `${parent}/` : "";
  if (!file.startsWith(prefix)) return null;
  const [folder, ...rest] = file.slice(prefix.length).split("/");
  return rest.length > 0 ? folder : null;
}

function folderGraph(files, parent) {
  const graph = new Map();
  const examples = new Map();
  for (const [file, targets] of files) {
    const from = siblingFolder(file, parent);
    if (!from) continue;
    for (const target of targets) {
      const to = siblingFolder(target, parent);
      if (!to || to === from) continue;
      if (!graph.has(from)) graph.set(from, new Set());
      graph.get(from).add(to);
      const key = `${from}\0${to}`;
      examples.set(key, [...(examples.get(key) ?? []), `${file} -> ${target}`]);
    }
  }
  return { graph, examples };
}

function check(scope) {
  const files = importGraph(scope);
  const problems = cycles(files).map((cycle) => `files import each other: ${cycle.join(", ")}`);
  if (scope.packageName) problems.push(...relativeValueImports(scope));
  const layers = Object.entries(scope.layersLowestFirst);
  const layerOf = (file) =>
    layers.findIndex(([, folders]) => folders.some((folder) => file.startsWith(`${folder}/`)));
  for (const [file, targets] of files) {
    const from = layerOf(file);
    if (from === -1) continue;
    for (const target of targets) {
      const to = layerOf(target);
      if (to > from)
        problems.push(
          `${layers[from][0]} imports upward from ${layers[to][0]}: ${file} -> ${target}`,
        );
    }
  }
  if (scope.parentOfLayeredFolders) {
    const folders = new Set(
      [...files.keys()].map((file) => siblingFolder(file, scope.parentOfLayeredFolders)),
    );
    for (const folder of folders) {
      const path = `${scope.parentOfLayeredFolders}/${folder}`;
      if (folder && layerOf(`${path}/`) === -1)
        problems.push(`${path} has no layer: place it in scripts/check-architecture.mjs`);
    }
  }
  for (const parent of scope.parentsOfAcyclicFolders) {
    const { graph, examples } = folderGraph(files, parent);
    for (const cycle of cycles(graph)) {
      const edges = cycle.flatMap((from) =>
        cycle.flatMap((to) => examples.get(`${from}\0${to}`) ?? []),
      );
      problems.push(
        `folders under ${parent || "."} form a cycle: ${cycle.join(", ")}\n    ${edges.join("\n    ")}`,
      );
    }
  }
  return problems;
}

const requested = process.argv.slice(2);
const unknown = requested.filter((name) => !SCOPES[name]);
if (unknown.length > 0) {
  console.error(`Unknown scope: ${unknown.join(", ")}. Use: ${Object.keys(SCOPES).join(", ")}`);
  process.exit(2);
}
let failed = false;
for (const name of requested.length > 0 ? requested : Object.keys(SCOPES)) {
  const problems = check(SCOPES[name]);
  if (problems.length === 0) continue;
  failed = true;
  console.error(`${SCOPES[name].root}: ${problems.length} architecture problem(s)`);
  for (const problem of problems) console.error(`  ${problem}`);
}
if (failed) process.exit(1);
console.log("Architecture: no import cycles, upward layer imports or relative shared imports.");
