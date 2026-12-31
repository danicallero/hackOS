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
  // They draw the Retry that `showFailure` and `RequestFeedback` already decided.
  "apps/mobile/components/error-toast.tsx",
  "apps/mobile/components/status-notice.tsx",
  // The button itself: every message that renders it asks `canRetry` first.
  "apps/web/src/components/common/retry-button.tsx",
  // The "don't" of the empty state: a failed read dressed as one.
  "apps/web/src/app/(public)/design-system/docs-data.tsx",
]);
// H55, #1935: `PageTitle` is the title of every page, so its size, its line and the small title that
// takes over in the bar cannot drift. A native large title starts on a line of UIKit's own.
const barTitleModule = "@/components/floating-title";
const barTitleOwners = new Set([
  "apps/mobile/components/page-title.tsx",
  "apps/mobile/components/titled-page.tsx",
]);
// What fades with the title, such as the state beside it, may follow it.
const titleFade = /^import \{ useLargeTitleFade \} from/;
// The design-system reference documents primitives themselves: its token and props tables are
// reference tables.
const docSite = "apps/web/src/app/(public)/design-system/";
const tableGrids = [
  "apps/web/src/components/common/calendar.tsx",
  docSite,
  "apps/web/src/app/(app)/schedule/",
  "apps/web/src/components/logistics/rsvp-matrix.tsx",
  // Its columns are the judges of one team, not fields of a record.
  "apps/web/src/components/common/evaluations-table.tsx",
  // Its cells are the days of a month.
  "apps/web/src/app/(app)/campaigns/campaign-calendar.tsx",
];
// docs/design/ui-standard.md §3: list rows only read. These grids are edited in place by design (T4, T7).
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
  // docs/design/web.md: the row paints its hover over exactly its own box.
  [/^row-link$/, "hover that bleeds past the row's hairline (list-row and row-target)"],
  [
    /^z-(?:[3-9]\d*|\d{2,}|\[.+\])$/,
    "z-index outside the scale (z-raised/sticky/pinned/nav/overlay/docked)",
  ],
  [/^text-\[[\d.]+(?:px|rem)\]$/, "arbitrary text size (type-* or text-xs)"],
  [
    /^rounded(?:-(?:xs|sm|md|lg|xl|2xl|3xl|t|b|l|r|tl|tr|bl|br)(?:-(?:xs|sm|md|lg|xl|2xl))?)?$/,
    "generic radius (rounded-control/surface/overlay/frame)",
  ],
  [/^rounded(?:-[a-z]{1,2})?-\[.+\]$/, "arbitrary radius"],
  [/^shadow(?:-(?:xs|sm|md|lg|xl|2xl))?$/, "generic shadow (shadow-floating/overlay)"],
  // docs/design/web.md § Web tokens, Spacing: layout gaps come from the tokens, so one change retunes every page.
  [
    /^(?:space-[xy]|gap(?:-[xy])?)-(?:5|6|8|10|12|1\.5|2\.5|\[.+\])$/,
    "section-sized or off-grid spacing (space-y-/gap-: use --page-section-gap between sections, --space-within-section inside one, --space-related between related controls, or gap-1/2/3/4)",
  ],
  [
    /^gap(?:-x)?-\(--page-section-gap\)$/,
    "page section gap beside content (--column-gap between columns, --space-within-section between fields or facts)",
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
/** The tag whose own `className` holds this text. */
function styledTag(node, source) {
  let at = node.parent;
  while (at && !ts.isJsxAttribute(at) && !ts.isStatement(at)) at = at.parent;
  return at && ts.isJsxAttribute(at) && at.name.getText(source) === "className"
    ? at.parent.parent.tagName.getText(source)
    : null;
}
// Native elements that have a shared component. Only the shared component itself (components/ui,
// the primitives above, these files) and the design-system docs may render them directly.
const nativeAllowed = new Set([
  "apps/web/src/components/common/shortcut-hint.tsx",
  "apps/web/src/components/common/plain-button.tsx",
]);
// Input types without a shared text control: choices, files and the hidden carrier.
// A single-answer choice is a RadioGroup, a ChoiceRow or a SegmentedControl, never a hand-styled
// radio: only these three draw the native input (docs/design/web.md § Shared details, Single-answer choices).
const radioOwners = [
  "apps/web/src/components/ui/radio-group.tsx",
  "apps/web/src/components/common/form-rows.tsx",
  "apps/web/src/components/common/segmented-control.tsx",
];
const nativeInputTypes = /^(?:radio|checkbox|file|hidden)$/;
// docs/design/web.md § Stable page height: a placeholder takes its height from the real component's constant, in
// components/common/skeletons.tsx, never from a number chosen at the call site.
const skeletonOwner = "apps/web/src/components/common/skeletons.tsx";
// docs/design/ui-standard.md §3: one "⋯" trigger.
// One icon, one meaning: these repeat what another icon already says.
const twinIcons = {
  // Two upright bars read as pause.
  Columns: "TableIcon",
  DotsThreeVertical: "MoreMenu",
  Export: "DownloadSimpleIcon",
  Gear: "GearSixIcon",
  Pencil: "PencilSimpleIcon",
};
const vagueLabel = "button that answers instead of naming its action (verb and object)";
const vagueWords = new Set(["yes", "no", "ok", "okay", "confirm"]);
const vagueKeys = new Set(
  ["common", "mobile", "web"].flatMap((name) =>
    Object.entries(JSON.parse(readFileSync(`packages/shared/locales/en/${name}.json`, "utf8")))
      .filter(([, text]) => typeof text === "string" && vagueWords.has(text.trim().toLowerCase()))
      .map(([key]) => key),
  ),
);
/** The node is `{t("key")}`, or a choice between such calls, whose text is one of those words. */
function answersOnly(node) {
  if (ts.isJsxExpression(node)) return Boolean(node.expression && answersOnly(node.expression));
  if (ts.isConditionalExpression(node))
    return answersOnly(node.whenTrue) || answersOnly(node.whenFalse);
  return (
    ts.isCallExpression(node) &&
    node.expression.getText() === "t" &&
    node.arguments.length === 1 &&
    ts.isStringLiteral(node.arguments[0]) &&
    vagueKeys.has(node.arguments[0].text)
  );
}
const moreMenuOwner = "apps/web/src/components/common/more-menu.tsx";
// These hold a list, a choice or a warning, which a `ContextualError` cannot.
const destructiveAlerts = new Set([
  "apps/web/src/components/common/contextual-error.tsx",
  "apps/web/src/app/(app)/settings/event/reset-judging-data-tab.tsx",
  "apps/web/src/app/(app)/judging/review-conflict-alert.tsx",
  "apps/web/src/app/(app)/applications/[id]/responses-tab.tsx",
  "apps/web/src/components/applications/application-export-panel.tsx",
  "apps/web/src/components/layout/pending-removal-screen.tsx",
  "apps/web/src/components/logistics/presence-timeline.tsx",
]);
/** Floats over the page, so it needs an opaque surface. */
const floatingAlert = "apps/web/src/components/common/stale-data-notice.tsx";
const readDown = /^(?:PageLayout|PageSection|EditorSection|SettingsSection|article)$/;
const boundedTask =
  /(?:Modal|Dialog|Sheet|Popover|Panel|Row|Cell|Toolbar|Bar|Dock)\w*$|^(?:li|td|tr)$/;
// docs/design/web.md § Elevation ladder: what stops the page, and the item in the hand.
const strongShadow = [
  "apps/web/src/components/ui/",
  "apps/web/src/components/common/drag-handle.tsx",
  floatingAlert,
  docSite,
];
/** Hour and half-hour lines differ in weight on purpose. */
const timeGrid = "apps/web/src/components/common/time-grid.tsx";
// The mark sits beside normal text, so it takes the size of an icon in a sentence. The last one is
// a row editor whose buttons are drawn at their own size.
const ownGlyphSize = new Set([
  "apps/web/src/components/common/info-hint.tsx",
  "apps/web/src/components/common/copy-value.tsx",
  "apps/web/src/components/common/inline-text-form.tsx",
]);
const hintOwners = ["apps/web/src/components/ui/", "apps/web/src/components/common/form-rows.tsx"];
const violations = [];
// docs/design/ui-standard.md §3: one view row per screen. Follows what each route draws, layouts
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
  const found = { imports: [], switchers: 0, lists: false, rows: false, named: new Map(), source };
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
    if (ts.isJsxOpeningElement(node) && node.tagName.getText(source) === "RowList")
      found.rows = true;
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}
// docs/design/ui-standard.md §1: tables, lists and inboxes take the whole width.
// The history at the end of a page stays folded, so it never makes the page a list.
const foldedList = "apps/web/src/components/audit/audit-history.tsx";
const drawsList = (file, seen = new Set()) => {
  if (file === foldedList || seen.has(file)) return false;
  seen.add(file);
  const found = moduleOf(file);
  return found.lists || found.imports.some((next) => drawsList(next, seen));
};
/** What a file gives a name that it draws as `{name}`. */
function valuesOf(name) {
  const values = [];
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText() === name.text && node.initializer)
      values.push(node.initializer);
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      node.left.getText() === name.text
    )
      values.push(node.right);
    ts.forEachChild(node, visit);
  };
  visit(name.getSourceFile());
  return values;
}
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
  // A list that is one section of a record reads at the width of the record. Outside a record, a
  // page of sections of rows is still a list (#1867).
  const record = !file.startsWith(appRoot) || file.includes("[");
  const listIsThePage = (node, names = named, seen = new Set(), inSection = false) => {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === "PageSection") {
      if (record) return false;
      inSection = true;
    }
    if (
      ts.isIdentifier(node) &&
      ts.isJsxExpression(node.parent) &&
      !ts.isJsxAttribute(node.parent.parent) &&
      !seen.has(node.text)
    ) {
      seen.add(node.text);
      return valuesOf(node).some((value) => listIsThePage(value, names, seen, inSection));
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText();
      if (tag === "RowList" || (!inSection && listTag.test(tag))) return true;
      const target = names.get(tag);
      if (target && !seen.has(target)) {
        seen.add(target);
        const next = moduleOf(target);
        // A file can export the list and the record it opens; only the one drawn here counts.
        const drawn =
          next.source.statements.find(
            (statement) => ts.isFunctionDeclaration(statement) && statement.name?.text === tag,
          ) ?? next.source;
        if ((next.lists || next.rows) && listIsThePage(drawn, next.named, seen, inSection))
          return true;
      }
    }
    return ts.forEachChild(node, (child) => listIsThePage(child, names, seen, inSection)) ?? false;
  };
  const visit = (node) => {
    if (
      ts.isJsxElement(node) &&
      node.openingElement.tagName.getText(source) === "PageLayout" &&
      !node.openingElement.attributes.getText(source).includes("width=") &&
      (holdsList(node) || drawsList(file) || node.children.some((child) => listIsThePage(child)))
    ) {
      const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      violations.push(`${file}:${line}: list or table capped at content width (width="workspace")`);
    }
    if (
      ts.isJsxElement(node) &&
      /width="reading"|max-w-\(--page-width-/.test(
        node.openingElement.attributes.getText(source),
      ) &&
      node.children.some((child) => listIsThePage(child))
    ) {
      const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      violations.push(
        `${file}:${line}: list or table capped short of the page (width="workspace")`,
      );
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}
// /design-system, Principles, "Each thing once". Compares the English text, so two keys with the
// same words count as one.
const webCopy = JSON.parse(readFileSync("packages/shared/locales/en/web.json", "utf8"));
const wordsOf = (key) => {
  const text = webCopy[key];
  if (typeof text !== "string") return null;
  const lastWordCharacter = text.split("").findLastIndex((character) => !/[\s:.]/.test(character));
  return text.slice(0, lastWordCharacter + 1).toLowerCase();
};
const titledTag =
  /^(?:PageSection|EditorSection|AnnotatedSection|LimitedSection|LaneSection|PageHeader)$/;
const drawsViews = /<(?:UnderlineNav|SettingsNav|SettingsLayout)\b/;
const namingAttributes = {
  CountFacts: "items",
  EmptyState: "title",
  FieldRow: "label",
  Property: "label",
  SelectProperty: "label",
  SwitchRow: "label",
  TextProperty: "label",
};
const namingElement = /^(?:h[1-6]|dt|legend|Label|FormLabel)$/;
const attributeOf = (tag, name) =>
  tag.attributes.properties.find(
    (attribute) => ts.isJsxAttribute(attribute) && attribute.name.getText() === name,
  );
/** Every text the node can show, one per branch of a choice. */
function textsOf(node) {
  const texts = new Set();
  const visit = (child) => {
    if (ts.isCallExpression(child) && child.expression.getText() === "t") {
      const keys = (argument) => {
        if (ts.isStringLiteral(argument)) texts.add(wordsOf(argument.text));
        else if (ts.isConditionalExpression(argument)) {
          keys(argument.whenTrue);
          keys(argument.whenFalse);
        }
      };
      if (child.arguments[0]) keys(child.arguments[0]);
    } else ts.forEachChild(child, visit);
  };
  visit(node);
  texts.delete(null);
  return texts;
}
const inFunction = (node) => {
  let current = node;
  while (current && !ts.isFunctionLike(current)) current = current.parent;
  return current;
};
const said = new Map();
function saidIn(file) {
  if (said.has(file)) return said.get(file);
  const { source } = moduleOf(file);
  const found = { views: new Set(), titles: [] };
  said.set(file, found);
  const lineOf = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const repeats = [];
  const hasViews = drawsViews.test(source.text);
  const visit = (node) => {
    // An entry of the view row: `{ value, label, … }`, or the `navItem("id", t("label"))` helper.
    if (hasViews && ts.isObjectLiteralExpression(node)) {
      const names = node.properties.map((property) => property.name?.getText(source));
      const label = node.properties.find((property) => property.name?.getText(source) === "label");
      if (
        label &&
        names.some((name) => /^(?:id|value|href)$/.test(name ?? "")) &&
        !names.some((name) => /^(?:type|options|icon|onSelect|onChange|header|items)$/.test(name))
      )
        for (const text of textsOf(label)) found.views.add(text);
    }
    if (hasViews && ts.isCallExpression(node) && node.expression.getText(source) === "navItem")
      for (const text of textsOf(node)) found.views.add(text);
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(source);
      const title = titledTag.test(tag) && attributeOf(node, "title");
      if (title && !attributeOf(node, "namedBy"))
        found.titles.push({ texts: textsOf(title), line: lineOf(node), node, tag });
      const naming = namingAttributes[tag] && attributeOf(node, namingAttributes[tag]);
      if (naming) repeats.push({ texts: textsOf(naming), node });
    }
    if (
      ts.isJsxElement(node) &&
      namingElement.test(node.openingElement.tagName.getText(source)) &&
      !node.openingElement.attributes.getText(source).includes("sr-only")
    )
      repeats.push({
        texts: new Set(node.children.flatMap((child) => [...textsOf(child)])),
        node,
      });
    // The first column names each row, so it is the one that reads as a second title.
    if (
      ts.isArrayLiteralExpression(node) &&
      node.elements[0] &&
      ts.isObjectLiteralExpression(node.elements[0])
    ) {
      const header = node.elements[0].properties.find(
        (property) => property.name?.getText(source) === "header",
      );
      if (header) repeats.push({ texts: textsOf(header), node, column: true });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  for (const { texts, line, node, tag } of found.titles) {
    if (tag === "PageHeader") continue;
    const section = ts.isJsxOpeningElement(node) ? node.parent : node;
    for (const other of repeats) {
      const beside =
        other.node.getStart(source) >= section.getStart(source) && other.node.end <= section.end;
      const summary =
        ts.isJsxSelfClosingElement(other.node) &&
        other.node.tagName.getText(source) === "CountFacts";
      if (
        (beside || ((summary || other.column) && inFunction(other.node) === inFunction(node))) &&
        [...texts].some((text) => other.texts.has(text))
      )
        violations.push(
          `${file}:${lineOf(other.node)}: says the title of its section again (line ${line}; a number goes in count)`,
        );
    }
  }
  return found;
}
function saysOnce(files) {
  const views = new Set(files.flatMap((file) => [...saidIn(file).views]));
  for (const file of files)
    for (const { texts, line, tag } of saidIn(file).titles) {
      // A page title sits over the views of its own file; another file's header is another page.
      const beside = tag === "PageHeader" ? saidIn(file).views : views;
      if ([...texts].some((text) => beside.has(text)))
        violations.push(
          `${file}:${line}: title repeats the view that opens it ('namedBy', or a name of its own)`,
        );
    }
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
  saysOnce([...seen]);
  // The Home layout hides its views on these routes, and a challenge renders without them.
  const hidden = /\/inbox\/preferences\/|\/\(home\)\/challenge\//.test(page);
  const shown = hidden ? drawing.filter((file) => !file.endsWith("(home)/layout.tsx")) : drawing;
  if (shown.length > 1)
    violations.push(`${page}: stacked view switchers, drawn by ${shown.join(" and ")}`);
}
// /design-system?view=side-panel-editor: the footer saves everything the panel shows.
const savesByItself = /^(?:Button|SubmitButton)$/;
// They load or upload something at once; neither saves a field of the panel.
const ownRequest = new Set([
  "apps/web/src/app/(app)/enterprises/logo-slot.tsx",
  "apps/web/src/components/exports/activity-export-panel.tsx",
]);
function oneSave(file) {
  if (file.startsWith(docSite)) return;
  const { source } = moduleOf(file);
  const lineOf = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const buttonIn = (node, owner, seen) => {
    const isTag = ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node);
    if (isTag) {
      const tag = node.tagName.getText();
      if (
        savesByItself.test(tag) &&
        (attributeOf(node, "loading") || attributeOf(node, "pending")) &&
        !ownRequest.has(owner)
      )
        return owner;
      const target = moduleOf(owner).named.get(tag);
      if (target && !/\/components\/(?:ui|common)\//.test(target) && !seen.has(target)) {
        seen.add(target);
        const inside = buttonIn(moduleOf(target).source, target, seen);
        if (inside) return inside;
      }
    }
    return ts.forEachChild(node, (child) => buttonIn(child, owner, seen));
  };
  const visit = (node) => {
    if (
      ts.isJsxElement(node) &&
      /^(?:SidePanelEditor|Modal)$/.test(node.openingElement.tagName.getText(source)) &&
      attributeOf(node.openingElement, "footer")
    )
      for (const child of node.children) {
        const owner = buttonIn(child, file, new Set());
        if (owner)
          violations.push(
            `${file}:${lineOf(node)}: a second save inside the panel, in ${owner} (one Save, in the footer)`,
          );
      }
    ts.forEachChild(node, visit);
  };
  visit(source);
}
function splitViewKeepsSelection(file) {
  const source = readFileSync(file, "utf8");
  if (/<SplitView\b/.test(source) && !/\buseHeldList\(/.test(source))
    violations.push(`${file}: SplitView items without useHeldList (the item being read vanishes)`);
  if (!file.startsWith(docSite) && /<SplitView\b/.test(source) && !/\buseSplitItem\(/.test(source))
    violations.push(`${file}: SplitView key without useSplitItem (the open item has no address)`);
}

// docs/design/ui-standard.md §3 States: what replaces an empty list is centred, so it is never a bare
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

// docs/design/ui-standard.md §3: a route with nothing to show is a `PageState`, never a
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

// docs/design/ui-standard.md §3: "not found" wears the lost art, never a warning or a magnifier.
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
      oneSave(path);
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
  /** Whether the nearest page part around the node is one people read down, not a dialog or a slot. */
  const endsPageForm = (node) => {
    for (let parent = node.parent; parent; parent = parent.parent) {
      if (ts.isJsxAttribute(parent) || ts.isPropertyAssignment(parent)) return false;
      if (!ts.isJsxElement(parent)) continue;
      const tag = parent.openingElement.tagName.getText(source);
      if (boundedTask.test(tag)) return false;
      if (readDown.test(tag)) return true;
    }
    return false;
  };
  /** A box, a line or a shadow that a shared component already draws. */
  const handMade = (text) => {
    const has = (pattern) => new RegExp(`(?:^|\\s)(?:${pattern})(?=\\s|$)`).test(text);
    if (
      !file.startsWith("apps/web/src/components/ui/") &&
      has("border") &&
      !has("border-dashed") &&
      (has("rounded-surface") || (has("rounded-control") && has("p-[345]")))
    )
      return "hand-made box (Surface or surfaceVariants, or rows with a line between them)";
    if (has("bg-muted\\/(?:5|[1-5]0)") && has("rounded-\\S+") && !has("border"))
      return "fill too faint to see on a panel or card (bg-muted, or no box)";
    if (file !== timeGrid && /(?:^|[\s:])(?:divide|border|bg)-border\/\d/.test(text))
      return "second divider tone (border-border, divide-border)";
    if (!strongShadow.some((path) => file.startsWith(path)) && has("shadow-overlay"))
      return "dialog shadow on something that floats (shadow-floating; LIFTED for a drag)";
    return null;
  };
  /** One drawing each for folds, bars, field help, panel footers and the icon of a button. */
  const sharedPiece = (node) => {
    const tag = node.tagName.getText(source);
    const attribute = (name) =>
      node.attributes.properties
        .find((a) => ts.isJsxAttribute(a) && a.name.getText(source) === name)
        ?.getText(source) ?? "";
    const className = attribute("className");
    if (tag === "details") report(node, "native details (Disclosure)");
    if (/^(?:Meter|Progress)$/.test(tag) && /(?<![\w-])h-/.test(className))
      report(node, "bar height by hand (size)");
    if (
      /^(?:p|span|div)$/.test(tag) &&
      /(?:hint|help|description|reason)/i.test(attribute("id")) &&
      /(?:type-meta|text-muted-foreground)/.test(className) &&
      !hintOwners.some((path) => file.startsWith(path))
    )
      report(node, "hand-made field help (HoverHint)");
    if (
      tag === "SidePanelEditor" &&
      !/cancel=\{false\}/.test(attribute("cancel")) &&
      /\bt\("cancel"\)/.test(attribute("footer"))
    )
      report(node, "Cancel in a side panel footer (the panel draws it; cancel={false} removes it)");
    if (/Icon$/.test(tag) && !ownGlyphSize.has(file) && /(?<![\w-])size-\d/.test(className))
      for (let parent = node.parent; parent; parent = parent.parent) {
        if (ts.isJsxAttribute(parent)) break;
        if (!ts.isJsxElement(parent) || parent.openingElement === node) continue;
        if (/^(?:Link)?IconButton$/.test(parent.openingElement.tagName.getText(source)))
          report(node, "icon sized inside an IconButton (the button sets it)");
      }
  };
  function visit(node) {
    if (!file.startsWith(docSite)) {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) sharedPiece(node);
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        const rule = handMade(node.text);
        if (rule) report(node, rule);
      }
    }
    // /design-system?view=button#position: a form read down a page ends on the left, Save first.
    if (
      ts.isJsxElement(node) &&
      /^(?:div|ActionGroup)$/.test(node.openingElement.tagName.getText(source)) &&
      /(?<![\w:-])(?:justify-end|justify-between|ml-auto)(?![\w-])/.test(
        node.openingElement.getText(source),
      ) &&
      node.children.some((child) =>
        /^(?:\{[^<]*)?<(?:SubmitButton\b|SaveStatus\b|Button\b[^<]*\sloading=)/.test(
          child.getText(source),
        ),
      ) &&
      !file.startsWith(docSite) &&
      endsPageForm(node)
    )
      report(node, "page form buttons on the right (FormActions, or ActionGroup with Save first)");
    // /design-system?view=side-panel-editor: a status is an icon and a word, never in its own box.
    if (
      ts.isJsxElement(node) &&
      /\bbg-/.test(attributeOf(node.openingElement, "className")?.getText(source) ?? "") &&
      /\brounded-/.test(attributeOf(node.openingElement, "className")?.getText(source) ?? "") &&
      node.children.some(
        (child) =>
          (ts.isJsxElement(child) || ts.isJsxSelfClosingElement(child)) &&
          /Status(?:Badge)?$/.test(
            (ts.isJsxElement(child) ? child.openingElement : child).tagName.getText(source),
          ),
      ) &&
      !file.startsWith(docSite)
    )
      report(node, "box around a status (SidePanelEditor state, PageHeader state, Property)");
    // docs/design/ui-standard.md §3: the expected state takes no badge.
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText(source) === "StatusBadge" &&
      !file.startsWith(docSite)
    ) {
      const tone = attributeOf(node, "tone")?.initializer;
      const choice = tone && ts.isJsxExpression(tone) ? tone.expression : undefined;
      if (
        choice &&
        ts.isConditionalExpression(choice) &&
        [choice.whenTrue, choice.whenFalse]
          .map((branch) => (ts.isStringLiteral(branch) ? branch.text : ""))
          .sort((a, b) => a.localeCompare(b))
          .join() === "neutral,success"
      )
        report(
          node,
          "badge on both a state and its opposite (badge the exception, text otherwise)",
        );
    }
    // docs/design/ui-standard.md §3: `StatusBadge` is the only status presentation.
    if (
      (ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node)) &&
      /^(?:[A-Z]\w*)?Status(?:Dot|Pill|Chip|Tag)s?$/.test(node.name?.getText(source) ?? "")
    )
      report(node, "second status presentation (StatusBadge)");
    // docs/design/ui-standard.md §3: only the page header contains a status.
    if (
      ts.isImportSpecifier(node) &&
      (node.propertyName ?? node.name).text === "ContainedStatusContext" &&
      !file.startsWith(docSite)
    )
      report(node, "status contained outside PageHeader");
    if (
      ts.isJsxAttribute(node) &&
      node.name.getText(source) === "state" &&
      /Header$/.test(node.parent.parent.tagName.getText(source)) &&
      /<(?:[a-z]\w*|SaveStatus|KeyFacts|Freshness)\b/.test(node.getText(source))
    )
      report(node, "PageHeader state holds only a status (facts and save states: meta)");
    if (
      ts.isJsxAttribute(node) &&
      node.name.getText(source) === "trailing" &&
      /Row$/.test(node.parent.parent.tagName.getText(source)) &&
      /<\w*Status(?:Badge)?\b/.test(node.getText(source)) &&
      !/<RowStatus\b/.test(node.getText(source))
    )
      report(node, "status at a row's trailing edge (PageRow status, RowStatus)");
    if (ts.isObjectLiteralExpression(node) && !file.startsWith(docSite)) {
      const field = (name) =>
        node.properties.find(
          (property) => ts.isPropertyAssignment(property) && property.name.getText(source) === name,
        )?.initializer;
      const cell = field("cell");
      if (cell && /<\w*Status(?:Badge)?\b/.test(cell.getText(source))) {
        if (field("align")?.getText(source) === '"right"')
          report(node, "right-aligned status column");
        if (field("id")?.getText(source) === '"name"')
          report(node, "status glued to the name (its own column)");
      }
    }
    if (
      ts.isImportSpecifier(node) &&
      /^TONE_(?:DOT|ICON|WASH)$/.test((node.propertyName ?? node.name).text) &&
      file !== "apps/web/src/components/common/dot.tsx"
    )
      report(node, "hand-drawn tone marker (Dot, StatusBadge)");
    if (
      !editable &&
      // Columns draw their cells; a plain module may hold a record with this field.
      file.endsWith(".tsx") &&
      ts.isPropertyAssignment(node) &&
      node.name.getText(source) === "editable" &&
      node.initializer.kind === ts.SyntaxKind.TrueKeyword
    )
      report(node, "editable table column");
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const name = node.moduleSpecifier.text;
      const glyph = /^@phosphor-icons\/react\/dist\/[cs]sr\/(\w+)$/.exec(name)?.[1];
      if (glyph && Object.hasOwn(twinIcons, glyph) && !file.startsWith(docSite))
        report(node, `second icon for one meaning (${twinIcons[glyph]})`);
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
      if (
        /^(?:input|Input)$/.test(tag) &&
        attrs.some(
          (a) =>
            ts.isJsxAttribute(a) &&
            a.name.getText(source) === "type" &&
            /^["'{]*(?:date|time|datetime-local|month|week)["'}]*$/.test(
              a.initializer?.getText(source) ?? "",
            ),
        )
      )
        report(node, "browser date or time field (DateTimeInput)");
      if (/Button$|MenuItem$/.test(tag) && !file.startsWith(docSite)) {
        const children = ts.isJsxOpeningElement(node) ? node.parent.children : [];
        for (const child of children) if (answersOnly(child)) report(child, vagueLabel);
      }
      if (!file.startsWith(docSite))
        for (const a of attrs)
          if (
            ts.isJsxAttribute(a) &&
            /^(?:confirm|cancel|submit)Label$/.test(a.name.getText(source)) &&
            a.initializer &&
            answersOnly(a.initializer)
          )
            report(a, vagueLabel);
      if (tag === "DotsThreeIcon" && file !== moreMenuOwner && !file.startsWith(docSite))
        report(node, "hand-built ⋯ menu (MoreMenu, RowActions)");
      if (
        tag === "Alert" &&
        !destructiveAlerts.has(file) &&
        !file.startsWith(docSite) &&
        attrs.some(
          (a) =>
            ts.isJsxAttribute(a) &&
            a.name.getText(source) === "variant" &&
            /"destructive"/.test(a.getText(source)),
        )
      )
        report(node, "hand-built error box (ContextualError)");
      if (tag === "Alert" && !file.startsWith(docSite) && file !== floatingAlert) {
        const className = attrs.find(
          (a) => ts.isJsxAttribute(a) && a.name.getText(source) === "className",
        );
        if (
          className &&
          /(?:^|[\s"'`:])(?:bg|text|border|rounded|p[xytrbl]?)-/.test(className.getText(source))
        )
          report(node, "restyled Alert (its variant sets the look)");
        const action = attrs.find(
          (a) => ts.isJsxAttribute(a) && a.name.getText(source) === "action",
        );
        if (action && /<Button\b/.test(action.getText(source)))
          report(node, "full-size button in an Alert (AlertAction)");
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
      // docs/design/ui-standard.md §3: the toolbar's search applies as it is typed.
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
      // docs/design/ui-standard.md §3: one primary per view, and it belongs to the header.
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
      // docs/design/ui-standard.md §3: UnderlineNav is the only view switcher.
      if (tag === "SectionNavigation") report(node, "SectionNavigation pills");
      if (
        tag === "ActionGroup" &&
        attrs.some((a) => ts.isJsxAttribute(a) && a.getText(source) === 'role="navigation"')
      )
        report(node, "pill navigation (use UnderlineNav)");
      // docs/design/ui-standard.md §3: it changes how the data looks, never which rows are in it.
      if (
        tag === "SegmentedControl" &&
        !file.startsWith(docSite) &&
        /value: "all"/.test(node.getText(source))
      )
        report(node, "SegmentedControl used as a filter (use FilterMenu)");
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
      if (
        /^(?:Button|IconButton)$/.test(tag) &&
        has("asChild") &&
        file !== "components/ui/link-button.tsx" &&
        children.some(
          (child) =>
            ts.isJsxElement(child) &&
            /^(?:Link|a)$/.test(child.openingElement.tagName.getText(source)),
        )
      )
        report(node, "hand-built link button (LinkButton, LinkIconButton)");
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
      ts.isJsxOpeningElement(node) &&
      node.tagName.getText(source) === "FormItem" &&
      /className="(?![^"]*\bflex-row\b)[^"]*\b(?:items-center|flex-wrap)\b/.test(
        node.getText(source),
      )
    )
      report(node, "FormItem laid out as a row without flex-row (it stacks by default)");
    if (
      (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
      /(?:^|\s)outline-none\b/.test(node.text) &&
      /(?:^|\s)focus-visible:outline-\d/.test(node.text) &&
      !/(?:^|\s)focus-visible:outline-solid\b/.test(node.text)
    )
      report(node, "outline-none hides this focus outline (add focus-visible:outline-solid)");
    if (
      (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
      /(?:^|\s)hover:bg-(?:muted|accent)\/\d+/.test(node.text) &&
      !/(?:^|\s)bg-(?:muted|accent)\/\d+/.test(node.text)
    )
      report(node, "hand-picked row hover (hover:bg-row-hover)");
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText(source) === "a" &&
      node.attributes.properties.some(
        (attribute) =>
          ts.isJsxAttribute(attribute) &&
          attribute.name.getText(source) === "target" &&
          attribute.initializer?.getText(source).includes("_blank"),
      ) &&
      !/NewTabNote|opens?InNewTab/.test(
        (ts.isJsxOpeningElement(node) ? node.parent : node).getText(source),
      )
    )
      report(node, "a link that opens a new tab without saying so (NewTabNote)");
    if (
      ts.isJsxOpeningElement(node) &&
      node.tagName.getText(source) === "fieldset" &&
      /["'\s]m-0\b/.test(node.getText(source))
    )
      report(node, "m-0 on a fieldset cancels the space its form gives it (the reset is global)");
    if (
      !tokenExempt.some((path) => file.startsWith(path)) &&
      (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
      /(?:^|\s)(?:focus-visible|has-focus-visible|has-\[:focus-visible\]):(?:ring-2|outline-2|ring-inset)(?:\s|$)/.test(
        node.text,
      )
    )
      report(node, "hand-drawn focus (focus-outline for actions, focus-inset for rows)");
    if (
      !tokenExempt.some((path) => file.startsWith(path)) &&
      (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
      /(?:^|\s)(?:duration-\d+|ease-linear|cursor-default)(?:\s|$)/.test(node.text)
    )
      report(
        node,
        "hand-picked motion or cursor (duration-(--motion-*), ease-(--ease-*), base cursor)",
      );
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
      ts.isJsxAttribute(node) &&
      node.name.getText(source) === "title" &&
      /^(?!iframe$|svg$)(?:[a-z]|\w+Primitive\.|PlainButton$|Link$|TableCell$|TableRow$)/.test(
        node.parent.parent.tagName.getText(source),
      )
    )
      report(node, "browser hint (HoverHint)");
    if (
      ts.isJsxElement(node) &&
      node.openingElement.tagName.getText(source) === "HoverHint" &&
      ts.isJsxElement(node.parent) &&
      node.parent.openingElement.attributes.properties.some(
        (property) => ts.isJsxAttribute(property) && property.name.getText(source) === "asChild",
      )
    )
      report(node, "HoverHint inside an asChild trigger, which loses its props (put it outside)");
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      /^_[a-z]/.test(node.name.text)
    )
      report(node, "variable nothing reads (delete it)");
    if (
      ts.isCallExpression(node) &&
      node.expression.getText(source) === "t" &&
      node.arguments[0] &&
      /"save"/.test(node.arguments[0].getText(source))
    )
      report(node, "Save without its object (saveChanges or a label that names it)");
    if (
      (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
      /^(?:Button|IconButton|LinkButton|LinkIconButton|MoreMenu)$/.test(
        styledTag(node, source) ?? "",
      ) &&
      node.text.split(/\s+/).some((word) => /^(?:[\w-]+:)*-m[lrsex]-/.test(word))
    )
      report(node, "button aligned by eye (flush)");
    if (
      ts.isJsxAttribute(node) &&
      node.name.getText(source) === "className" &&
      /^(?:fieldset|dl|FormItem|ModalForm)$/.test(node.parent.parent.tagName.getText(source)) &&
      node.getText(source).includes("(--page-section-gap)")
    )
      report(node, "page section gap between fields (--space-within-section)");
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const words = node.text.split(/\s+/);
      const drawsBox =
        words.includes("border") &&
        words.some((word) => /^rounded-(?:surface|overlay|frame)$/.test(word));
      if (
        (drawsBox || styledTag(node, source) === "Surface") &&
        words.some((word) => /^(?:[\w@-]+:)*p[xytbse]?-(?:2\.5|[3-9]|3\.5|1\d)$/.test(word))
      )
        report(node, "box padding outside --inset-compact/surface/overlay (Surface padding)");
    }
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
// H72: theme.css is the only file that holds a colour, so one edit there reaches every screen and the
// design system alike. A canvas reads its token with getComputedStyle.
const colourFiles = new Set([
  "apps/web/src/styles/theme.css",
  // Pixels inside a picture, not interface colours.
  "apps/web/src/lib/compress-image.ts",
  "packages/shared/src/mascot-avatars.ts",
  "packages/shared/src/brand-colors.ts",
  "packages/shared/src/winner-medal.ts",
  "apps/web/src/app/(public)/design-system/sample-images.ts",
]);
const rawColour =
  /#(?:[\da-f]{8}|[\da-f]{6})\b|["']#[\da-f]{3,4}["']|\b(?:rgba?|hsla?|oklch|oklab)\(\s*[\d.]/i;
// Second names for a colour that already has one. Tailwind drops an unknown class in silence.
const retiredColour =
  /(?<![\w-])(?:(?:bg|text|border|ring|fill|stroke|from|to|via|outline|divide)-(?:[lrtbxy]-)?|--)(?:surface-(?:canvas|1|2|overlay|inset)|(?:card|popover|secondary|accent|warning|success|destructive|field)-foreground|secondary|print-ink|schedule-other|(?:hackos-)?shell|sidebar(?:-(?:foreground|primary|accent|border|ring)(?:-foreground)?)?)(?![\w-])/;
// The scale in theme.css, plus Tailwind names it leaves out, which would render as nothing. TV sizes
// in `em` against its own canvas.
const looseType = /(?<![\w-])text-(?:(?:lg|xl|3xl|8xl|9xl|meta)(?![\w-])|\[[\d.]+(?:px|rem)\])/;
const cssSize =
  /(?<![\w-])font-size:(?!\s*(?:var\(--(?:font-size|text)-|0\s*;|inherit\b|[\d.]+em\b))/;
// docs/design/web.md § Web tokens: the hand-written pieces of a type role, and the role that owns them.
const roleCopies = [
  [["text-xs", "text-muted-foreground"], "type-meta", /^font-(?:medium|semibold|bold)$/],
  [["text-xs", "font-medium"], "type-label"],
  [["type-meta", "font-medium"], "type-label"],
  [["text-sm", "font-medium"], "type-row-title"],
  [["text-sm", "font-semibold"], "type-subheading"],
  [["text-base", "font-semibold"], "type-section-title"],
  [["text-2xl", "font-semibold", "tabular-nums"], "type-figure"],
  [["text-4xl", "font-semibold", "tabular-nums"], "type-figure text-4xl"],
];
// A control's label is not a heading: its size variants restyle it.
const buttonLabel = "apps/web/src/components/ui/button.tsx";
const tvSurface = "apps/web/src/app/(public)/tv/";
const wordmark = "apps/web/src/components/common/brand.tsx";
const fieldTag = /^(?:Input|Textarea|PasswordInput|SelectTrigger|input|textarea|select)$/;
const fieldFile = /\/components\/ui\/(?:input|textarea|select|password-input)\.tsx$/;
function typography(file) {
  if (file.startsWith(tvSurface)) return;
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
  const visit = (node, tag) => {
    const inner =
      ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)
        ? node.tagName.getText(source)
        : tag;
    if (
      ts.isJsxAttribute(node) &&
      node.name.getText(source) === "titleControl" &&
      /<\w*Status(?:Badge)?\b/.test(node.getText(source))
    )
      report(node, "status passed as the title's control (PageHeader state)");
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      const words = node.text.split(/\s+/);
      const bare = words.map((word) => word.replace(/^(?:\[[^\]]*\]:|[^\s:[]+:)+/, ""));
      if (file !== buttonLabel)
        for (const [parts, role, unless] of roleCopies)
          if (
            parts.every((part) => words.includes(part)) &&
            !words.some((word) => unless?.test(word))
          )
            report(node, `hand-written type role (${role})`);
      if (
        words.some((word) => /^(?:type-[a-z-]+|text-(?:xs|sm|base|\dxl))$/.test(word)) &&
        bare.some((word) => /^leading-(?!none$)/.test(word))
      )
        report(node, "line height beside a type size (the size brings its own)");
      if (
        file !== wordmark &&
        words.some((word, index) =>
          /^-?tracking-/.test(bare[index])
            ? true
            : bare[index] === "uppercase" && !word.startsWith("first-letter:"),
        )
      )
        report(node, "uppercase or letter-spacing (docs/design/README.md § Shared rules)");
      if (
        /^(?:Button|LinkButton)$/.test(tag ?? "") &&
        words.some((word) => /^max-sm:(?:(?:w|size)-control$|px-(?!0$))/.test(word))
      )
        report(node, 'padding of a button by width (iconOnly="phone")');
      if (
        (fieldTag.test(tag ?? "") || fieldFile.test(file)) &&
        words.some((word) =>
          /^(?:max-)?(?:sm|md|lg|xl|2xl|pointer-fine|pointer-coarse):text-(?:xs|sm|base)$/.test(
            word,
          ),
        )
      )
        report(node, "field text sized by screen (globals.css keeps 16 px on touch)");
    }
    ts.forEachChild(node, (child) => visit(child, inner));
  };
  visit(source);
}
function colours(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) colours(path);
    else if (/\.(?:tsx?|css)$/.test(path) && !/\.(?:test|spec)\.tsx?$/.test(path)) {
      const code = readFileSync(path, "utf8").replace(
        /\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*/gm,
        (comment) => comment.replace(/[^\n]/g, " "),
      );
      if (path.startsWith("apps/web/") && !path.endsWith(".css")) typography(path);
      for (const [index, line] of code.split("\n").entries()) {
        if (path.endsWith(".css") && cssSize.test(line))
          violations.push(`${path}:${index + 1}: font-size without a token (theme.css)`);
        if (!colourFiles.has(path) && rawColour.test(line))
          violations.push(`${path}:${index + 1}: colour outside theme.css (use a token)`);
        if (looseType.test(line))
          violations.push(
            `${path}:${index + 1}: size outside the type scale (docs/design/web.md § Web tokens)`,
          );
        if (retiredColour.test(line))
          violations.push(
            `${path}:${index + 1}: retired colour name (docs/design/web.md § Elevation ladder)`,
          );
      }
    }
  }
}
for (const root of roots) walk(root);
for (const root of retryRoots) walkRetry(root);
for (const root of ["apps/mobile/app", "apps/mobile/components"])
  for (const name of readdirSync(root, { recursive: true })) {
    const file = join(root, name);
    if (!/\.tsx?$/.test(file) || barTitleOwners.has(file)) continue;
    for (const [index, line] of readFileSync(file, "utf8").split("\n").entries())
      if (/\bheaderLargeTitle: (?!false)/.test(line))
        violations.push(`${file}:${index + 1}: native large title (use TitledPage)`);
      else if (
        (line.includes(`"${barTitleModule}"`) ||
          /from "\.{1,2}\/(?:.*\/)?floating-title"/.test(line)) &&
        !titleFade.test(line)
      )
        violations.push(`${file}:${index + 1}: own bar title (use TitledPage or DetailPage)`);
  }
colours("apps/web/src");
colours("packages/shared/src");
routes(appRoot, []);
// The page patterns are the copied model; the entries beside them show the mistake on purpose.
for (const name of readdirSync(docSite))
  if (name.endsWith("-specimens.tsx") || name.endsWith("-specimen.tsx"))
    saysOnce([`${docSite}${name}`]);
// H55, #1935: `TwoPane` is the only list beside a detail, so its split, divider and placeholder
// cannot drift. The activity route asks for the split only to hand itself over to the Schedule.
const splitOwners = new Set([
  "apps/mobile/components/two-pane.tsx",
  "apps/mobile/components/schedule-detail-screen.tsx",
]);
for (const root of ["apps/mobile/app", "apps/mobile/components"])
  for (const name of readdirSync(root, { recursive: true })) {
    const file = join(root, name);
    if (!/\.tsx?$/.test(file) || splitOwners.has(file)) continue;
    for (const [index, line] of readFileSync(file, "utf8").split("\n").entries())
      if (/\blistDetailLayout\b/.test(line))
        violations.push(`${file}:${index + 1}: own list and detail split (use TwoPane)`);
  }
// H55, #1935: `HeaderActions` writes a header's buttons once, for the glass bar and for the drawn one.
// The scanners share their bar with the sync queue's state and its badge.
const toolbarOwners = new Set([
  "apps/mobile/components/header-actions.tsx",
  "apps/mobile/components/activity-scanner-screen.tsx",
  "apps/mobile/components/general-scanner-screen.tsx",
  "apps/mobile/components/scanner-queue-button.tsx",
]);
for (const root of ["apps/mobile/app", "apps/mobile/components"])
  for (const name of readdirSync(root, { recursive: true })) {
    const file = join(root, name);
    if (!/\.tsx?$/.test(file) || toolbarOwners.has(file)) continue;
    for (const [index, line] of readFileSync(file, "utf8").split("\n").entries())
      if (/<Stack\.Toolbar\b/.test(line))
        violations.push(`${file}:${index + 1}: own header buttons (use HeaderActions)`);
  }
// H55, #1935: `usePullRefresh` is the only pull to refresh, and a failure never prints the raw
// message of an exception. `sync-queue-screen.tsx` still has its own copy.
const refreshOwners = new Set([
  "apps/mobile/components/app-refresh-control.tsx",
  "apps/mobile/components/sync-queue-screen.tsx",
]);
for (const root of ["apps/mobile/app", "apps/mobile/components"])
  for (const name of readdirSync(root, { recursive: true })) {
    const file = join(root, name);
    if (!file.endsWith(".tsx")) continue;
    for (const [index, line] of readFileSync(file, "utf8").split("\n").entries()) {
      if (/<(?:App)?RefreshControl\b/.test(line) && !refreshOwners.has(file))
        violations.push(`${file}:${index + 1}: own refresh control (use usePullRefresh)`);
      if (/\bmessage=\{[^}]*\.message\b/.test(line))
        violations.push(
          `${file}:${index + 1}: raw error message (use showFailure or apiErrorText)`,
        );
    }
  }
// One way to turn a caught value into an Error and one to write a JSON request.
const helperOwners = new Set([
  "apps/mobile/lib/to-error.ts",
  "apps/mobile/lib/json-body.ts",
  // It stores the headers with the scan and sends them later.
  "apps/mobile/lib/scanner-model.ts",
]);
for (const root of ["apps/mobile/app", "apps/mobile/components", "apps/mobile/lib"])
  for (const name of readdirSync(root, { recursive: true })) {
    const file = join(root, name);
    if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file) || helperOwners.has(file)) continue;
    const source = readFileSync(file, "utf8");
    const at = (index) => `${file}:${source.slice(0, index).split("\n").length}`;
    for (const match of source.matchAll(
      /instanceof Error\s*\?\s*\w+\s*:\s*new Error|\w as Error\b/g,
    ))
      violations.push(`${at(match.index)}: own Error conversion (use toError)`);
    for (const match of source.matchAll(/["']content-type["']:\s*["']application\/json["']/gi))
      violations.push(`${at(match.index)}: own JSON request (use apiMutation or jsonBody)`);
  }
// H8: admins rename the default roles, so the API finds them by `seed_key`.
for (const root of ["apps/api/src", "apps/api/scripts"])
  for (const name of readdirSync(root, { recursive: true })) {
    const file = join(root, name);
    if (!/\.(?:ts|mjs)$/.test(file)) continue;
    for (const [index, line] of readFileSync(file, "utf8").split("\n").entries())
      if (/\bname = '(?:Mentor|Participant|Hacker|Sponsor|Organizer|Volunteer)'/.test(line))
        violations.push(`${file}:${index + 1}: default role looked up by name (use seed_key)`);
  }
// docs/design/README.md § Event time (H45, H47): the phone's clock only dates what this device did.
const deviceClockOwners = new Set([
  "apps/mobile/lib/clock-options.ts",
  "apps/mobile/components/scan-details.tsx",
  "apps/mobile/components/scan-log-screen.tsx",
  "apps/mobile/components/statistics-screen.tsx",
  "apps/mobile/components/sync-queue-screen.tsx",
  // Names the months of the picker: no moment is shown.
  "apps/mobile/components/date-time-field.tsx",
]);
for (const root of ["apps/mobile/app", "apps/mobile/components", "apps/mobile/lib"])
  for (const name of readdirSync(root, { recursive: true })) {
    const file = join(root, name);
    if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file) || deviceClockOwners.has(file))
      continue;
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/\.toLocale(?:Date|Time)String\(|\bformatDeviceClock\(/g))
      violations.push(
        `${file}:${source.slice(0, match.index).split("\n").length}: date in the phone's time zone (use formatEventTime)`,
      );
  }
// `api` adds a key that survives a lost answer; a new one on each press makes the retry run twice.
for (const root of [...roots, "apps/web/src/lib", "apps/web/src/hooks"])
  for (const name of readdirSync(root, { recursive: true })) {
    const file = join(root, name);
    if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file)) continue;
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/["']Idempotency-Key["']:\s*crypto\.randomUUID\(\)/g))
      violations.push(
        `${file}:${source.slice(0, match.index).split("\n").length}: random Idempotency-Key (let api add it)`,
      );
  }
// H50: a language picked on the web belongs to the account, or the next load brings the old one back.
const languageOwners = new Set([
  "apps/web/src/lib/i18n.ts",
  "apps/web/src/hooks/use-language-choice.ts",
  // The wall follows the venue's setting, never the account of whoever opened it (H41).
  "apps/web/src/app/(public)/tv/tv-display.tsx",
]);
const resolvesText =
  /^(?:resolve(?:ScheduleText|ActivityText|Location|Room|LocalizedText|MirroredText)|pickText|displayText)$/;
for (const root of [...roots, "apps/web/src/lib", "apps/web/src/hooks"])
  for (const name of readdirSync(root, { recursive: true })) {
    const file = join(root, name);
    if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file) || languageOwners.has(file)) continue;
    const text = readFileSync(file, "utf8");
    const at = (index) => `${file}:${text.slice(0, index).split("\n").length}`;
    for (const match of text.matchAll(/\bsetLanguage\b[^;=]*\}\s*=\s*useLocale\(\)/g))
      violations.push(
        `${at(match.index)}: language set for this page only (use useLanguageChoice)`,
      );
    for (const match of text.matchAll(
      /\bnew Intl\.([A-Z]\w+)\([\s[]*(?:intlLocales|language|locale|LOCALE_CODES)\b|\.toLocale(?:Date|Time)?String\(\s*(?:language|locale|LOCALE_CODES)\b/g,
    )) {
      const helper = { DateTimeFormat: "dateFormat", ListFormat: "joinNames" }[match[1]];
      if (helper || !match[0].endsWith("intlLocales"))
        violations.push(
          `${at(match.index)}: Chrome has no Galician and answers in its own language (use ${helper ?? "intlLocales"})`,
        );
    }
    if (!/\b(?:resolve[A-Z]\w+|pickText|displayText)\(/.test(text)) continue;
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    (function visit(node, stored) {
      const callee = ts.isCallExpression(node) ? node.expression.getText(source) : "";
      if (stored && resolvesText.test(callee))
        violations.push(
          `${at(node.getStart(source))}: translated text kept in state (store the record and resolve on render)`,
        );
      const inside = stored || /^set[A-Z]\w*$/.test(callee);
      ts.forEachChild(node, (child) => visit(child, inside));
    })(source, false);
  }
// A page that moves one block a pixel or six hides a gap that is wrong in the shared layout.
const appPages = "apps/web/src/app/(app)";
for (const name of readdirSync(appPages, { recursive: true })) {
  const file = join(appPages, name);
  if (!/\.tsx$/.test(file) || /\.test\.tsx$/.test(file)) continue;
  const text = readFileSync(file, "utf8");
  for (const match of text.matchAll(/(?<=["\s:])-m[tby]-(?:px|0\.5|1\.5|2\.5|\[)/g))
    violations.push(
      `${file}:${text.slice(0, match.index).split("\n").length}: block nudged by hand (fix the gap in the shared layout)`,
    );
}
// The browser tests start at a fixed time: one that read the real one failed when its dates passed.
const browserTests = "e2e/browser";
const realClockOwners = new Set(["clock.ts", "progress-reporter.ts"]);
for (const name of readdirSync(browserTests)) {
  if (!name.endsWith(".ts") || realClockOwners.has(name)) continue;
  const file = join(browserTests, name);
  const text = readFileSync(file, "utf8");
  const report = (index, message) =>
    violations.push(`${file}:${text.slice(0, index).split("\n").length}: ${message}`);
  for (const match of text.matchAll(/\bDate\.now\(\)|\bnew Date\(\s*\)/g))
    report(match.index, "real time in a browser test (use now from ./clock)");
  for (const match of text.matchAll(/\.newContext\(/g))
    report(match.index, "a context at the real time (use newContext from ./clock)");
  if (name === "fixtures.ts") continue;
  for (const match of text.matchAll(/import \{[^}]*\btest\b[^}]*\} from "@playwright\/test"/g))
    report(match.index, "a test at the real time (import test from ./fixtures)");
  for (const match of text.matchAll(/\.finished\b|\(\{ finished \}\)/g))
    report(match.index, "a wait that fails when a render cancels the animation (use motionEnds)");
}
const current = [...new Set(violations)].sort((a, b) => a.localeCompare(b));
for (const entry of current) console.error(entry);
if (current.length) process.exitCode = 1;
else console.log("Pattern guard passed.");
