#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import ts from "typescript";

const roots = ["apps/web/src/app", "apps/web/src/components"];
const primitives = new Set([
  "state-column.tsx",
  "page-header.tsx",
  "list-toolbar.tsx",
  "data-table.tsx",
  "page-section.tsx",
  "form-rows.tsx",
  "status-badge.tsx",
  "empty-state.tsx",
  "search-field.tsx",
  "segmented-control.tsx",
  "underline-nav.tsx",
  "modal.tsx",
  "side-panel-editor.tsx",
  "table-add-row.tsx",
]);
// R038: Retry shows only when `canRetry` (mobile `isTransientError`) says it can help.
const retryRoots = [...roots, "apps/mobile/app", "apps/mobile/components"];
const retryExempt = new Set([
  // #1014: autosave stays paused after any failed save until one succeeds.
  "apps/web/src/app/(app)/judging/review-form.tsx",
  // An empty result and a crashed render, not a refused request.
  "apps/web/src/app/(app)/logistics/stats/before-panels.tsx",
  "apps/web/src/components/layout/full-page-error.tsx",
  // H25: a queued scan can be accepted later without changing it.
  "apps/mobile/components/sync-queue-screen.tsx",
  "apps/mobile/components/scanner-transaction-status.tsx",
  // They draw the Retry that `showFailure` and `RequestFeedback` already decided.
  "apps/mobile/components/error-toast.tsx",
  "apps/mobile/components/status-notice.tsx",
]);
// The design-system reference documents primitives themselves: its token and props tables are
// reference tables.
const docSite = "apps/web/src/app/(public)/design-system/";
const tableGrids = [
  docSite,
  "apps/web/src/app/(app)/schedule/",
  "apps/web/src/components/logistics/rsvp-matrix.tsx",
];
// docs/ui-standard.md §3: list rows only read. These grids are edited in place by design (T4, T7).
const editableGrids = [
  ...tableGrids,
  "apps/web/src/app/(app)/settings/libraries/library-table.tsx",
];
const cellControl =
  /^(?:Select|SelectTrigger|Switch|Input|Textarea|Checkbox|InlineSelectCell|InlineTextCell|input|select|textarea)$/;
// The TV wall scales in em on its own canvas and the design-system docs demonstrate
// raw values on purpose.
const tokenExempt = ["apps/web/src/app/(public)/tv/", "apps/web/src/app/(public)/design-system/"];
// The wordmark scales in em with its font size, so its letter gap cannot be a rem token.
const spacingAllowlist = ["apps/web/src/components/common/brand.tsx"];
const tokenRules = [
  [
    /^z-(?:[3-9]\d*|\d{2,}|\[.+\])$/,
    "z-index outside the scale (z-raised/sticky/pinned/nav/overlay/docked)",
  ],
  [/^text-\[[\d.]+(?:px|rem)\]$/, "arbitrary text size (type-* or text-xs/meta)"],
  [
    /^rounded(?:-(?:xs|sm|md|lg|xl|2xl|3xl|t|b|l|r|tl|tr|bl|br)(?:-(?:xs|sm|md|lg|xl|2xl))?)?$/,
    "generic radius (rounded-control/surface/overlay/frame)",
  ],
  [/^rounded(?:-[a-z]{1,2})?-\[.+\]$/, "arbitrary radius"],
  [/^shadow(?:-(?:xs|sm|md|lg|xl|2xl))?$/, "generic shadow (shadow-floating/overlay)"],
  // docs/design-web.md § Web tokens, Spacing: layout gaps come from the tokens, so one change retunes every page.
  [
    /^(?:space-[xy]|gap(?:-[xy])?)-(?:5|6|8|10|12|1\.5|2\.5|\[.+\])$/,
    "section-sized or off-grid spacing (space-y-/gap-: use --page-section-gap between sections, --space-within-section inside one, --space-related between related controls, or gap-1/2/3/4)",
  ],
  [/^h-\[var\(--control-height-.+\)\]$/, "control height (h-control/-xs/-lg)"],
  [
    /^(?:bg|text|border|ring|fill|stroke)-(?:black|white|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d+)(?:\/\d+)?$/,
    "palette colour (use a token)",
  ],
  [
    /^(?:bg|text|border|ring|fill|stroke|from|via|to)-[\w-]+\/(?!(?:0|5|10|20|30|40|50|60|70|80|90|100)$)\d+$/,
    "opacity outside 5/10…90",
  ],
];
// Native elements that have a shared component. Only the shared component itself (components/ui,
// the primitives above, these files) and the design-system docs may render them directly.
const nativeAllowed = new Set([
  "apps/web/src/components/common/shortcut-hint.tsx",
  "apps/web/src/components/common/plain-button.tsx",
]);
// Input types without a shared text control: choices, files and the hidden carrier.
// A single-answer choice is a RadioGroup, a ChoiceRow or a SegmentedControl, never a hand-styled
// radio: only these three draw the native input (docs/design-web.md § Shared details, Single-answer choices).
const radioOwners = [
  "apps/web/src/components/ui/radio-group.tsx",
  "apps/web/src/components/common/form-rows.tsx",
  "apps/web/src/components/common/segmented-control.tsx",
];
const nativeInputTypes = /^(?:radio|checkbox|file|hidden)$/;
// docs/design-web.md § Stable page height: a placeholder takes its height from the real component's constant, in
// components/common/skeletons.tsx, never from a number chosen at the call site.
const skeletonOwner = "apps/web/src/components/common/skeletons.tsx";
const violations = [];
// docs/ui-standard.md §3: one view row per screen. Follows what each route draws, layouts
// included, so a subset tab row under a tabbed section fails here.
const switcherTag =
  /^(?:UnderlineNav|ObjectViewsNav|HomeSectionHeader|ProjectsSectionHeader|HelpDeskSectionHeader)$/;
/** They define the switchers: the files that draw one are what counts. */
const switcherDefinitions = new Set([
  "apps/web/src/components/common/underline-nav.tsx",
  "apps/web/src/components/common/object-views-nav.tsx",
  "apps/web/src/components/common/section-navigation.tsx",
  "apps/web/src/app/(app)/help-desk/section-header.tsx",
]);
const appRoot = "apps/web/src/app";
const listTag = /^(?:DataTable|SplitView|ListToolbar)$/;
const modules = new Map();
function moduleOf(file) {
  if (modules.has(file)) return modules.get(file);
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const found = { imports: [], switchers: 0, lists: false, named: new Map(), source };
  modules.set(file, found);
  const visit = (node) => {
    if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) {
      const name = node.moduleSpecifier.text;
      const base = name.startsWith("@/")
        ? `apps/web/src/${name.slice(2)}`
        : name.startsWith(".")
          ? join(dirname(file), name)
          : null;
      const target = base && [`${base}.tsx`, `${base}/index.tsx`].find(existsSync);
      if (target) {
        found.imports.push(target);
        const clause = node.importClause;
        if (clause?.name) found.named.set(clause.name.text, target);
        for (const element of clause?.namedBindings?.elements ?? [])
          found.named.set(element.name.text, target);
      }
    }
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      switcherTag.test(node.tagName.getText(source)) &&
      !switcherDefinitions.has(file)
    )
      found.switchers += 1;
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      listTag.test(node.tagName.getText(source))
    )
      found.lists = true;
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}
// docs/ui-standard.md §1: tables, lists and inboxes take the whole width.
const drawsList = (file, seen = new Set()) => {
  if (seen.has(file)) return false;
  seen.add(file);
  const found = moduleOf(file);
  return found.lists || found.imports.some((next) => drawsList(next, seen));
};
function listWidth(file) {
  if (file.startsWith(docSite)) return;
  const { source, named } = moduleOf(file);
  const holdsList = (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(source);
      if (listTag.test(tag) || (named.has(tag) && drawsList(named.get(tag)))) return true;
    }
    return ts.forEachChild(node, holdsList) ?? false;
  };
  const visit = (node) => {
    if (
      ts.isJsxElement(node) &&
      node.openingElement.tagName.getText(source) === "PageLayout" &&
      !node.openingElement.attributes.getText(source).includes("width=") &&
      (holdsList(node) || drawsList(file))
    ) {
      const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      violations.push(`${file}:${line}: list or table capped at content width (width="workspace")`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}
function routes(dir, layouts) {
  const layout = join(dir, "layout.tsx");
  const chain = existsSync(layout) ? [...layouts, layout] : layouts;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) routes(join(dir, entry.name), chain);
    else if (entry.name === "page.tsx") checkRoute(join(dir, entry.name), chain);
  }
}
function checkRoute(page, layouts) {
  if (page.startsWith(docSite)) return;
  const seen = new Set();
  const drawing = [];
  const follow = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const found = moduleOf(file);
    if (found.switchers) drawing.push(file);
    found.imports.forEach(follow);
  };
  [...layouts, page].forEach(follow);
  // The Home layout hides its views on these routes, and a challenge renders without them.
  const hidden = /\/inbox\/preferences\/|\/\(home\)\/challenge\//.test(page);
  const shown = hidden ? drawing.filter((file) => !file.endsWith("(home)/layout.tsx")) : drawing;
  if (shown.length > 1)
    violations.push(`${page}: stacked view switchers, drawn by ${shown.join(" and ")}`);
}
function splitViewKeepsSelection(file) {
  const source = readFileSync(file, "utf8");
  if (/<SplitView\b/.test(source) && !/\buseHeldList\(/.test(source) && !file.startsWith(docSite))
    violations.push(`${file}: SplitView items without useHeldList (the item being read vanishes)`);
}

// docs/ui-standard.md §3 States: what replaces an empty list is centred, so it is never a bare
// muted paragraph.
const emptyCondition = /^(?:![\w.]+ && )*(?:!(?:[\w.?]+)\.length|[\w.?]+\.length === 0)$/;
function handRolledEmpty(node, source) {
  if (!ts.isJsxElement(node) || !/^(?:p|div)$/.test(node.openingElement.tagName.getText(source)))
    return false;
  if (!/className="[^"]*\btext-muted-foreground\b/.test(node.openingElement.getText(source)))
    return false;
  const content = node.children.filter((child) => !ts.isJsxText(child) || child.text.trim());
  if (content.length !== 1 || !/^\{t\(\s*"\w+",?\s*\)\}$/.test(content[0].getText(source)))
    return false;
  let branch = node;
  while (ts.isParenthesizedExpression(branch.parent)) branch = branch.parent;
  const owner = branch.parent;
  const condition =
    ts.isConditionalExpression(owner) && owner.whenTrue === branch
      ? owner.condition
      : ts.isBinaryExpression(owner) && owner.right === branch
        ? owner.left
        : ts.isReturnStatement(owner)
          ? returnCondition(owner)
          : null;
  return condition !== null && emptyCondition.test(condition.getText(source));
}
function returnCondition(statement) {
  const parent = ts.isBlock(statement.parent) ? statement.parent.parent : statement.parent;
  return ts.isIfStatement(parent) ? parent.expression : null;
}

// docs/ui-standard.md §3: a route with nothing to show is a `PageState`, never a
// region's error or a bare illustration that leaves no way back.
function pageStates(file) {
  if (!file.endsWith("/page.tsx") || !file.startsWith(`${appRoot}/(app)/`)) return;
  const source = readFileSync(file, "utf8");
  if (
    /art="warning"/.test(source) ||
    /return[\s(]*<(?:ContextualError|HelpdeskError)\b/.test(source)
  )
    violations.push(`${file}: whole-page error state outside PageState`);
}

// docs/ui-standard.md §3: "not found" wears the lost art, never a warning or a magnifier.
function lostArt(file) {
  const source = readFileSync(file, "utf8");
  for (const [element] of source.matchAll(/<PageState\b.*?\/>/gs))
    if (/title=\{[^}]*(?:NotFound|FormGone)/.test(element) && !element.includes('"lost"'))
      violations.push(`${file}: a "not found" PageState without art="lost"`);
}

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (path !== "apps/web/src/components/ui") walk(path);
    } else if (
      /\.[jt]sx?$/.test(path) &&
      !/\.(?:test|spec)\.[jt]sx?$/.test(path) &&
      !(path.startsWith("apps/web/src/components/common/") && primitives.has(entry.name))
    ) {
      scan(path);
      splitViewKeepsSelection(path);
      listWidth(path);
      pageStates(path);
      lostArt(path);
    }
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
  const editable = editableGrids.some((path) => file.startsWith(path));
  const inCell = (node) => {
    for (let parent = node.parent; parent; parent = parent.parent)
      if (
        ts.isPropertyAssignment(parent) &&
        parent.name.getText(source) === "cell" &&
        ts.isObjectLiteralExpression(parent.parent)
      )
        return true;
    return false;
  };
  /** Whether the node sits in the `action` prop of a `PageSection`. */
  const inSectionAction = (node) => {
    for (let parent = node.parent; parent; parent = parent.parent)
      if (ts.isJsxAttribute(parent))
        return (
          parent.name.getText(source) === "action" &&
          parent.parent.parent.tagName.getText(source) === "PageSection"
        );
    return false;
  };
  function visit(node) {
    if (
      !editable &&
      ts.isPropertyAssignment(node) &&
      node.name.getText(source) === "editable" &&
      node.initializer.kind === ts.SyntaxKind.TrueKeyword
    )
      report(node, "editable table column");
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
      // docs/web/components.md § Avatars: an account's photo comes from its API row.
      if (
        tag === "UserAvatar" &&
        !file.startsWith(docSite) &&
        has("userId") &&
        /\bimage=\{(?:null|undefined)\}/.test(node.attributes.getText(source))
      )
        report(node, "account photo discarded (pass the row's photoUrl to UserAvatar)");
      if (
        tag === "input" &&
        !radioOwners.includes(file) &&
        attrs.some(
          (a) =>
            ts.isJsxAttribute(a) &&
            a.name.getText(source) === "type" &&
            a.initializer &&
            ts.isStringLiteral(a.initializer) &&
            a.initializer.text === "radio",
        )
      )
        report(node, "raw radio input (RadioGroup, ChoiceRow, SegmentedControl)");
      if (!tokenExempt.some((path) => file.startsWith(path)) && !nativeAllowed.has(file)) {
        const attr = (name) =>
          attrs.find((a) => ts.isJsxAttribute(a) && a.name.getText(source) === name);
        const literal = (name) => {
          const initializer = attr(name)?.initializer;
          return initializer && ts.isStringLiteral(initializer) ? initializer.text : undefined;
        };
        if (tag === "input") {
          // A spread (dropzone props) carries its own type.
          const spread = attrs.some(ts.isJsxSpreadAttribute);
          if (!spread && !nativeInputTypes.test(literal("type") ?? ""))
            report(node, "raw text input (Input, SearchField, PasswordInput, DateTimeInput)");
        }
        if (tag === "textarea") report(node, "raw textarea (Textarea)");
        if (tag === "select") report(node, "raw select (Select)");
        if (tag === "kbd") report(node, "raw kbd (ShortcutKbd)");
        if (tag === "button" && !has("hidden")) report(node, "raw button (Button, IconButton)");
        if (
          tag === "p" &&
          literal("role") === "alert" &&
          /text-destructive/.test(literal("className") ?? "")
        )
          report(node, "inline error text (FieldError)");
      }
      if (tag === "Skeleton" && file !== skeletonOwner && !file.startsWith(docSite)) {
        const className = attrs.find(
          (a) => ts.isJsxAttribute(a) && a.name.getText(source) === "className",
        );
        if (className && /(?:^|[\s"'`:])h-\d/.test(className.getText(source)))
          report(node, "raw Skeleton height (components/common/skeletons.tsx)");
      }
      if (tag === "table" && !tableGrids.some((path) => file.startsWith(path)))
        report(node, "raw table");
      if (/^CaretRight(?:Icon)?$/.test(tag) && inCell(node)) report(node, "chevron in table cell");
      if (!editable && cellControl.test(tag) && inCell(node))
        report(node, "form control in table cell");
      // docs/ui-standard.md §3: the toolbar's search applies as it is typed.
      if (
        tag === "ListToolbar" &&
        attrs.some(
          (a) =>
            ts.isJsxAttribute(a) &&
            a.name.getText(source) === "actions" &&
            /MagnifyingGlassIcon/.test(a.getText(source)),
        )
      )
        report(node, "search button beside the search field");
      // docs/ui-standard.md §3: one primary per view, and it belongs to the header.
      if ((tag === "Button" || tag === "SubmitButton") && inSectionAction(node)) {
        const variant = attrs.find(
          (a) => ts.isJsxAttribute(a) && a.name.getText(source) === "variant",
        );
        if (!variant || variant.initializer?.getText(source) === '"default"')
          report(node, "primary button as a section action (variant outline)");
      }
      // `truncate` does nothing on an inline link: the text runs over its neighbours.
      if (/^(?:a|Link)$/.test(tag)) {
        const classes = attrs.find(
          (a) => ts.isJsxAttribute(a) && a.name.getText(source) === "className",
        );
        const words = classes?.getText(source).split(/[\s"'`{}(),=]+/) ?? [];
        if (
          words.includes("truncate") &&
          !words.some((word) => /^(?:block|inline-block|flex|inline-flex|grid)$/.test(word))
        )
          report(node, "truncate on an inline link (add block)");
      }
      if (tag === "DataTable" && has("searchable")) report(node, "DataTable searchable");
      if (tag === "PageHeader" && has("actions")) report(node, "PageHeader actions");
      // docs/ui-standard.md §3: UnderlineNav is the only view switcher.
      if (tag === "SectionNavigation") report(node, "SectionNavigation pills");
      if (
        tag === "ActionGroup" &&
        attrs.some((a) => ts.isJsxAttribute(a) && a.getText(source) === 'role="navigation"')
      )
        report(node, "pill navigation (use UnderlineNav)");
      if (tag === "SegmentedControl" && ts.isJsxElement(node.parent)) {
        const options = node.parent.children.filter(
          (child) =>
            (ts.isJsxElement(child) || ts.isJsxSelfClosingElement(child)) &&
            (ts.isJsxElement(child) ? child.openingElement : child).tagName.getText(source) ===
              "TabsTrigger",
        );
        const mapped = node.parent.children.some(
          (child) => ts.isJsxExpression(child) && /\.map\(/.test(child.getText(source)),
        );
        if (
          options.length > 4 ||
          /<Link\b|href=/.test(node.parent.getText(source)) ||
          (mapped && /href/.test(node.parent.getText(source)))
        )
          report(node, "SegmentedControl used as navigation");
      }
      const children = ts.isJsxElement(node.parent)
        ? node.parent.children.filter((child) => !ts.isJsxText(child) || child.text.trim())
        : [];
      // `asChild` renders its one child as the control: a link with a text label is not icon-only.
      const labelledSlot =
        has("asChild") &&
        children.length === 1 &&
        ts.isJsxElement(children[0]) &&
        children[0].children.some(
          (child) => (ts.isJsxText(child) && child.text.trim()) || ts.isJsxExpression(child),
        );
      const iconOnly =
        !labelledSlot &&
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
      ts.isJsxAttribute(node) &&
      node.name.getText(source) === "nav" &&
      /<SegmentedControl\b/.test(node.getText(source))
    )
      report(node, "segmented control as page views (use UnderlineNav)");
    if (
      !tokenExempt.some((path) => file.startsWith(path)) &&
      !nativeAllowed.has(file) &&
      (ts.isStringLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node)) &&
      /(?:^|[\s:])animate-spin\b/.test(node.text)
    )
      report(node, "hand-rolled spinner (Spinner)");
    if (
      (ts.isStringLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node)) &&
      /(?:^|[\s:])(?:duration|ease)-(?!\(--(?:motion|ease)-)[\w[\].-]+/.test(node.text)
    )
      report(node, "motion utility");
    if (
      !tokenExempt.some((path) => file.startsWith(path)) &&
      (ts.isStringLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node)) &&
      /\s|^[a-z-]+/.test(node.text) &&
      node.text.length < 600
    ) {
      for (const word of node.text.split(/\s+/)) {
        const utility = word
          .replace(/^(?:[\w-]+|\[[^\]]+\]):+/, "")
          .replace(/^(?:[\w@[\]&>*().:=-]+:)+/, "");
        const rule = tokenRules.find(([pattern]) => pattern.test(utility));
        if (rule && !(rule[1].startsWith("section-sized") && spacingAllowlist.includes(file)))
          report(node, rule[1]);
      }
    }
    if (!file.startsWith(docSite) && handRolledEmpty(node, source))
      report(
        node,
        "hand-rolled empty text (EmptyState, or EmptyLine where a drawing does not fit)",
      );
    ts.forEachChild(node, visit);
  }
  visit(source);
}
/** A hand-drawn Retry, or a new Error standing in for the caught one, which always reads as transient. */
function scanRetry(file) {
  const text = readFileSync(file, "utf8");
  if (!/retry/i.test(text)) return;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const decides = /\b(?:canRetry|isTransientError)\(/.test(text) || retryExempt.has(file);
  const report = (node, rule) =>
    violations.push(
      `${file}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}: ${rule}`,
    );
  (function visit(node) {
    if (
      !decides &&
      ts.isCallExpression(node) &&
      node.expression.getText(source) === "t" &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0]) &&
      /retry$/i.test(node.arguments[0].text)
    )
      report(node, "Retry without canRetry/isTransientError (R038)");
    if (
      ts.isJsxAttribute(node) &&
      node.name.getText(source) === "error" &&
      /^\{\s*new Error\(/.test(node.initializer?.getText(source) ?? "") &&
      node.parent.properties.some(
        (other) => ts.isJsxAttribute(other) && other.name.getText(source) === "onRetry",
      )
    )
      report(node, "new Error beside onRetry (pass the caught error, R038)");
    ts.forEachChild(node, visit);
  })(source);
}
function walkRetry(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walkRetry(path);
    else if (path.endsWith(".tsx") && !path.endsWith(".test.tsx")) scanRetry(path);
  }
}
for (const root of roots) walk(root);
for (const root of retryRoots) walkRetry(root);
routes(appRoot, []);
const current = [...new Set(violations)].sort((a, b) => a.localeCompare(b));
for (const entry of current) console.error(entry);
if (current.length) process.exitCode = 1;
else console.log("Pattern guard passed.");
