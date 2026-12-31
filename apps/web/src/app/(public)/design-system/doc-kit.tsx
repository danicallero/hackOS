"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FieldRow, Row, RowGroup, SwitchRow } from "@/components/common/form-rows";
import { SegmentedControl } from "@/components/common/segmented-control";
import { StatusBadge } from "@/components/common/status-badge";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useIsMobile } from "@/hooks/use-mobile";
import { DESIGN_SYSTEM_ENTRIES, type DesignSystemEntry } from "@/lib/design-system-registry";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useUrlTab } from "@/lib/url-tab";
import { cn } from "@/lib/utils";
import { designSystemHref } from "./samples";

export function entryName(entry: DesignSystemEntry, t: (key: MessageKey) => string) {
  return entry.label ? t(entry.label) : (entry.name ?? entry.id);
}

function subscribeTheme(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

function useThemeKey() {
  return useSyncExternalStore(
    subscribeTheme,
    () => document.documentElement.className,
    () => "",
  );
}

/** Read from the rendered element so the page stays true to the stylesheet. */
const COLOUR_FUNCTION = /^(color|oklch|oklab|lab|lch|hsl|hwb|rgba?)\([^()]*\)$/;

/** The browser reports modern color spaces verbatim; painting a pixel yields the sRGB hex. */
function toHex(value: string): string {
  if (!COLOUR_FUNCTION.test(value)) return value;
  const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!context) return value;
  context.canvas.width = context.canvas.height = 1;
  context.clearRect(0, 0, 1, 1);
  context.fillStyle = value;
  context.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
  const hex = [r, g, b].map((channel) => channel.toString(16).padStart(2, "0")).join("");
  return a === 255 ? `#${hex}` : `#${hex}${a.toString(16).padStart(2, "0")}`;
}

export function useComputedValue(prop: string | readonly string[]) {
  const ref = useRef<HTMLDivElement | null>(null);
  const theme = useThemeKey();
  const [value, setValue] = useState("");
  const key = typeof prop === "string" ? prop : prop.join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: `theme` is the re-read trigger
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const style = getComputedStyle(element);
    const read = (name: string) =>
      toHex(
        String(
          name.startsWith("--")
            ? style.getPropertyValue(name)
            : ((style as unknown as Record<string, string>)[name] ?? ""),
        ).trim(),
      );
    setValue(key.split(",").map(read).join(", "));
  }, [key, theme]);
  return [ref, value] as const;
}

export function Code({ children }: { children: ReactNode }) {
  return <code className="font-mono text-xs wrap-anywhere">{children}</code>;
}

export function Sample({
  className,
  style,
  prop,
  theme,
  children,
}: {
  className?: string;
  style?: React.CSSProperties;
  prop: string | readonly string[];
  /** Forces one theme whatever the page uses. */
  theme?: "light" | "dark";
  children?: ReactNode;
}) {
  const [ref, value] = useComputedValue(prop);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className={cn("inline-flex shrink-0", theme)}>
        <div ref={ref} className={className} style={style}>
          {children}
        </div>
      </div>
      <span className="min-w-0 whitespace-normal text-muted-foreground">
        <Code>{value}</Code>
      </span>
    </div>
  );
}

export function TokenTable({
  columns,
  children,
}: {
  columns: readonly MessageKey[];
  children: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {columns.map((column) => (
            <TableHead key={column}>{t(column)}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>{children}</TableBody>
    </Table>
  );
}

export function NameCells({ token, utility }: { token: string; utility: string }) {
  return (
    <>
      <TableCell>
        <Code>{token}</Code>
      </TableCell>
      <TableCell>
        <Code>{utility}</Code>
      </TableCell>
    </>
  );
}

export interface PropRow {
  name: string;
  type: string;
  default?: string;
  description: MessageKey;
  required?: boolean;
  /** The values of a union, offered by the playground. */
  values?: readonly string[];
  /** Starting text of a text prop in the playground. */
  sample?: MessageKey;
  /** The playground cannot show this one, such as `asChild`. */
  fixed?: boolean;
}

function PropName({ row }: { row: PropRow }) {
  const { t } = useLocale();
  return (
    <>
      <Code>{row.name}</Code>
      {row.required && (
        <span className="type-meta ml-2 text-destructive">{t("designSystemRequired")}</span>
      )}
    </>
  );
}

export function PropsTable({ rows }: { rows: readonly PropRow[] }) {
  const { t } = useLocale();
  const narrow = useIsMobile();
  if (narrow)
    return (
      <ul className="divide-y">
        {rows.map((row) => (
          <li key={row.name} className="space-y-1 py-3">
            <p>
              <PropName row={row} />
            </p>
            <p className="text-muted-foreground">
              <Code>{row.default ? `${row.type} = ${row.default}` : row.type}</Code>
            </p>
            <p className="text-sm text-pretty">{t(row.description)}</p>
          </li>
        ))}
      </ul>
    );
  return (
    <TokenTable
      columns={[
        "designSystemColProp",
        "designSystemColType",
        "designSystemColDefault",
        "designSystemColDescription",
      ]}
    >
      {rows.map((row) => (
        <TableRow key={row.name}>
          <TableCell className="min-w-32 align-top whitespace-normal">
            <PropName row={row} />
          </TableCell>
          <TableCell className="min-w-32 max-w-64 align-top whitespace-normal">
            <Code>{row.type}</Code>
          </TableCell>
          <TableCell className="align-top whitespace-normal">
            {row.default && (
              <span className="wrap-normal">
                <code className="font-mono text-xs">{row.default}</code>
              </span>
            )}
          </TableCell>
          <TableCell className="min-w-56 align-top whitespace-normal text-pretty">
            {t(row.description)}
          </TableCell>
        </TableRow>
      ))}
    </TokenTable>
  );
}

export type PlaygroundValues = Record<string, string | boolean>;

export const controlOf = (row: PropRow) =>
  row.fixed
    ? null
    : row.values
      ? "options"
      : row.type === "boolean"
        ? "switch"
        : row.sample
          ? "text"
          : null;

function startingValues(rows: readonly PropRow[], t: (key: MessageKey) => string) {
  return Object.fromEntries(
    rows.flatMap((row): [string, string | boolean][] => {
      const control = controlOf(row);
      if (control === "options")
        return [[row.name, row.default?.replaceAll('"', "") ?? row.values?.[0] ?? ""]];
      if (control === "switch") return [[row.name, row.default === "true"]];
      return control === "text" && row.sample ? [[row.name, t(row.sample)]] : [];
    }),
  );
}

function PlaygroundControl({
  row,
  value,
  onChange,
}: {
  row: PropRow;
  value: string | boolean;
  onChange: (value: string | boolean) => void;
}) {
  const id = `playground-${row.name}`;
  if (typeof value === "boolean")
    return <SwitchRow id={id} label={row.name} checked={value} onCheckedChange={onChange} />;
  if (!row.values)
    return (
      <FieldRow id={id} label={row.name}>
        <Input id={id} value={value} onChange={(event) => onChange(event.target.value)} />
      </FieldRow>
    );
  if (row.values.length <= 4)
    return (
      <Row className="flex-wrap justify-between gap-2 py-2">
        <span aria-hidden="true" className="text-sm">
          {row.name}
        </span>
        <SegmentedControl
          label={row.name}
          value={value}
          onValueChange={onChange}
          items={row.values.map((option) => ({ value: option, label: option }))}
        />
      </Row>
    );
  return (
    <FieldRow id={id} label={row.name}>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {row.values.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FieldRow>
  );
}

/** Its controls come from the props table, so the two cannot disagree. */
function Playground({
  rows,
  render,
}: {
  rows: readonly PropRow[];
  render: (values: PlaygroundValues) => ReactNode;
}) {
  const { t } = useLocale();
  const [changed, setChanged] = useState<PlaygroundValues>({});
  const values = { ...startingValues(rows, t), ...changed };
  return (
    <div className="space-y-3">
      <Preview className="min-h-32 justify-center">{render(values)}</Preview>
      <RowGroup>
        {rows.filter(controlOf).map((row) => (
          <PlaygroundControl
            key={row.name}
            row={row}
            value={values[row.name]}
            onChange={(value) => setChanged((current) => ({ ...current, [row.name]: value }))}
          />
        ))}
      </RowGroup>
      <Button
        variant="link"
        disabled={Object.keys(changed).length === 0}
        onClick={() => setChanged({})}
      >
        {t("designSystemReset")}
      </Button>
    </div>
  );
}

export function Preview({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      data-example
      className={cn(
        // Centred, a block that folds would move its own button.
        "flex flex-wrap items-center gap-4 rounded-surface border bg-background p-(--inset-overlay) has-data-[slot=collapsible]:items-start",
        className,
      )}
    >
      {children}
    </div>
  );
}

export interface Guideline {
  /** The rule as an instruction, above its pair of examples. */
  rule?: MessageKey;
  why?: MessageKey;
  do: { text: MessageKey; demo?: ReactNode };
  dont: { text: MessageKey; demo?: ReactNode };
}

function Verdict({
  tone,
  text,
  demo,
}: {
  tone: "success" | "danger";
  text: MessageKey;
  demo?: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <div data-verdict className="min-w-0 space-y-3 rounded-surface border p-(--inset-surface)">
      <div data-verdict-part>
        <StatusBadge tone={tone}>
          {t(tone === "success" ? "designSystemDo" : "designSystemDont")}
        </StatusBadge>
      </div>
      {demo && (
        <div data-example className="flex flex-wrap items-center gap-3">
          {demo}
        </div>
      )}
      <p data-verdict-part className="text-sm">
        {t(text)}
      </p>
    </div>
  );
}

export function DoDont({ items }: { items: readonly Guideline[] }) {
  const { t } = useLocale();
  return (
    <div className="space-y-4">
      {items.map((item) => (
        <div key={item.do.text} className="space-y-3">
          {item.rule && (
            <div className="space-y-1 pt-2">
              <h3 className="type-subheading">{t(item.rule)}</h3>
              {item.why && <p className="max-w-prose text-pretty">{t(item.why)}</p>}
            </div>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            <Verdict tone="success" {...item.do} />
            <Verdict tone="danger" {...item.dont} />
          </div>
        </div>
      ))}
    </div>
  );
}

export const DOC_SECTIONS = {
  family: "designSystemSecFamily",
  playground: "designSystemSecPlayground",
  preview: "designSystemSecPreview",
  variants: "designSystemSecVariants",
  states: "designSystemSecStates",
  props: "designSystemSecProps",
  anatomy: "designSystemSecAnatomy",
  guidelines: "designSystemSecGuidelines",
  position: "designSystemSecPosition",
  writing: "designSystemSecWriting",
  accessibility: "designSystemSecAccessibility",
  related: "designSystemSecRelated",
} as const satisfies Record<string, MessageKey>;

export type DocSectionId = keyof typeof DOC_SECTIONS;

const SETTLING_MS = 1000;

/**
 * H72: the first render changes the height of what is above, and Firefox can scroll the section off
 * the screen after that. Until the page settles or someone moves it, the section stays in place.
 */
function jumpTo(id: string) {
  const section = document.getElementById(id);
  if (!section) return;
  section.scrollIntoView();
  const place = section.getBoundingClientRect().top;
  const settled = new AbortController();
  const { signal } = settled;
  setTimeout(() => settled.abort(), SETTLING_MS);
  for (const input of ["wheel", "touchstart", "pointerdown", "keydown"])
    window.addEventListener(input, () => settled.abort(), { signal, passive: true });
  const stay = () => {
    if (Math.abs(section.getBoundingClientRect().top - place) > 1) section.scrollIntoView();
  };
  window.addEventListener("scroll", stay, { signal, passive: true });
}

/** H72: what the address names can come after the browser looked for it, and WebKit does not look again. */
export function useAnchor(id: string) {
  useEffect(() => {
    if (window.location.hash === `#${id}`) jumpTo(id);
  }, [id]);
}

export function DocSection({
  id,
  title,
  named = false,
  children,
}: {
  id: string;
  title: MessageKey;
  /** The tab above already shows this title. */
  named?: boolean;
  children: ReactNode;
}) {
  const { t } = useLocale();
  useAnchor(id);
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-6 space-y-3">
      <h2 id={`${id}-heading`} className={named ? "sr-only" : "type-section-title border-b pb-2"}>
        {t(title)}
      </h2>
      {children}
    </section>
  );
}

export function MatrixRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid items-center gap-x-4 gap-y-2 has-data-[slot=collapsible]:items-baseline sm:grid-cols-[8rem_1fr]">
      <span className="type-meta">{label}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

export interface VariantNote {
  label: string;
  text: MessageKey;
  /** With a demo, the variant is told on its own: name, when to use it, and the thing itself. */
  title?: MessageKey;
  demo?: ReactNode;
}

export function prop(
  name: string,
  type: string,
  description: MessageKey,
  defaultValue?: string,
): PropRow {
  return { name, type, description, default: defaultValue };
}

export function booleanProp(name: string, description: MessageKey): PropRow {
  return { name, type: "boolean", default: "false", description };
}

export function requiredProp(name: string, type: string, description: MessageKey): PropRow {
  return { name, type, description, required: true };
}

export function textGuideline(doText: MessageKey, dontText: MessageKey): Guideline {
  return { do: { text: doText }, dont: { text: dontText } };
}

export interface ComponentDoc {
  /** "<Name> does …": one sentence, what its neighbours do not do. */
  purpose: MessageKey;
  /** Names the alternative too. */
  usage?: MessageKey;
  accessibility: MessageKey;
  preview: ReactNode;
  /** The live example whose props the reader changes; its controls come from `props`. */
  playground?: (values: PlaygroundValues) => ReactNode;
  variantNotes?: readonly VariantNote[];
  /** Entry ids, or `id#section` for one section of a page. */
  related?: readonly string[];
  variants?: ReactNode;
  states?: ReactNode;
  props: readonly PropRow[];
  /** Its numbered parts. */
  anatomy?: ReactNode;
  guidelines?: readonly Guideline[];
  /** Where it goes in a page, a dialog, a card or a row. */
  position?: readonly Guideline[];
  /** What its text or its name says. */
  writing?: readonly Guideline[];
}

const DOC_PARTS = {
  examples: {
    label: "designSystemPartExamples",
    sections: ["family", "playground", "preview", "variants", "states"],
  },
  usage: {
    label: "designSystemPartUsage",
    sections: ["anatomy", "guidelines", "position", "writing", "accessibility", "related"],
  },
  props: { label: "designSystemSecProps", sections: ["props"] },
} as const satisfies Record<string, { label: MessageKey; sections: readonly DocSectionId[] }>;

export type DocPart = keyof typeof DOC_PARTS;
const PARTS = Object.keys(DOC_PARTS) as DocPart[];

/** Parts only earn their place when the examples alone fill a page. */
export const hasParts = (doc: ComponentDoc) =>
  [doc.playground, doc.preview, doc.variants || doc.variantNotes, doc.states].filter(Boolean)
    .length >= 3;

/** Without parts everything is one page, in the order `sectionsOf` lists. */
const ONE_PAGE: readonly DocSectionId[] = [
  ...DOC_PARTS.examples.sections,
  "anatomy",
  "guidelines",
  "position",
  "writing",
  "accessibility",
  "props",
  "related",
];

export const partOf = (section: string) =>
  PARTS.find((part) => (DOC_PARTS[part].sections as readonly string[]).includes(section));

/** `tab` belongs to the examples, which show tabs of their own. */
export const useDocPart = () =>
  useUrlTab<DocPart>({ values: PARTS, defaultValue: "examples", param: "part" });

export interface FamilyRow {
  entry: DesignSystemEntry;
  /** Something small enough to compare in a row; without it only the purpose is shown. */
  glance?: ReactNode;
  purpose: MessageKey;
}

export function ComponentPage({
  doc,
  family = [],
}: {
  doc: ComponentDoc;
  family?: readonly FamilyRow[];
}) {
  const { t } = useLocale();
  const { tab, setTab } = useDocPart();
  const sections: Partial<Record<DocSectionId, ReactNode>> = {
    family: family.length > 0 && <FamilyTable rows={family} />,
    playground: doc.playground && <Playground rows={doc.props} render={doc.playground} />,
    preview: doc.preview,
    variants: (doc.variants || doc.variantNotes) && (
      <>
        {doc.variantNotes && <VariantList notes={doc.variantNotes} />}
        {doc.variants}
      </>
    ),
    states: doc.states,
    anatomy: doc.anatomy,
    guidelines: doc.guidelines && <DoDont items={doc.guidelines} />,
    position: doc.position && <DoDont items={doc.position} />,
    writing: doc.writing && <DoDont items={doc.writing} />,
    accessibility: <AccessibilityNote text={doc.accessibility} />,
    related: doc.related && doc.related.length > 0 && <RelatedList ids={doc.related} />,
    props: doc.props.length > 0 && <PropsTable rows={doc.props} />,
  };
  const parts = PARTS.filter((part) => DOC_PARTS[part].sections.some((id) => sections[id]));
  const section = (ids: readonly DocSectionId[], named = false) =>
    ids.map(
      (id) =>
        sections[id] && (
          <DocSection key={id} id={id} title={DOC_SECTIONS[id]} named={named}>
            {sections[id]}
          </DocSection>
        ),
    );
  const current = parts.includes(tab) ? tab : "examples";
  const parted = hasParts(doc);
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    const follow = () => {
      const id = window.location.hash.slice(1);
      const part = partOf(id);
      if (!part) return;
      if (parted) setTab(part);
      setTarget(id);
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [parted, setTab]);

  // A hidden section cannot be scrolled to, so the jump waits for its tab to be on screen.
  useEffect(() => {
    if (!target || (parted && partOf(target) !== current)) return;
    jumpTo(target);
    setTarget(null);
  }, [target, parted, current]);

  // A section left in the address would bring its own tab back on reload.
  const choose = (part: string) => {
    if (window.location.hash)
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    setTab(part);
  };

  return (
    <div className="space-y-6">
      {doc.usage && <UsageNote text={doc.usage} />}
      {parted ? (
        <Tabs value={current} onValueChange={choose} className="gap-6">
          <UnderlineNav<DocPart>
            label={t("designSystemParts")}
            value={current}
            onValueChange={choose}
            items={parts.map((part) => ({ value: part, label: t(DOC_PARTS[part].label) }))}
          />
          {parts.map((part) => (
            <TabsContent
              key={part}
              value={part}
              forceMount
              hidden={part !== current}
              className="min-w-0 space-y-8"
            >
              {section(DOC_PARTS[part].sections, DOC_PARTS[part].sections.length === 1)}
            </TabsContent>
          ))}
        </Tabs>
      ) : (
        <div className="space-y-8">{section(ONE_PAGE)}</div>
      )}
    </div>
  );
}

function FamilyTable({ rows }: { rows: readonly FamilyRow[] }) {
  const { t } = useLocale();
  const shown = rows.some((row) => row.glance);
  return (
    <ul className="divide-y">
      {rows.map(({ entry, glance, purpose }) => {
        const name = entryName(entry, t);
        return (
          <li
            key={entry.id}
            className={cn(
              "grid items-center gap-x-(--space-within-section) gap-y-2 py-3",
              shown && "sm:grid-cols-[13rem_minmax(0,1fr)]",
            )}
          >
            {shown && <div className="flex min-w-0">{glance}</div>}
            {/* Every purpose opens with the component's name, which is the link. */}
            <p className="text-pretty">
              <Link
                href={designSystemHref(entry.id)}
                className="font-medium underline underline-offset-4"
              >
                {name}
              </Link>
              {t(purpose).slice(name.length)}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

function UsageNote({ text }: { text: MessageKey }) {
  const { t } = useLocale();
  return <p className="max-w-prose text-pretty">{t(text)}</p>;
}

function VariantList({ notes }: { notes: readonly VariantNote[] }) {
  const { t } = useLocale();
  if (notes.some((note) => note.demo))
    return notes.map((note) => (
      <div key={note.label} className="space-y-3 pb-3">
        <div className="space-y-1">
          <h3 className="type-subheading flex flex-wrap items-baseline gap-x-2">
            {note.title && t(note.title)}
            <span className="text-muted-foreground font-normal">
              <Code>{note.label}</Code>
            </span>
          </h3>
          <p className="max-w-prose text-pretty">{t(note.text)}</p>
        </div>
        <Preview>{note.demo}</Preview>
      </div>
    ));
  return (
    <ul className="max-w-prose list-disc space-y-1 pl-5">
      {notes.map((note) => (
        <li key={note.label}>
          <Code>{note.label}</Code>: {t(note.text)}
        </li>
      ))}
    </ul>
  );
}

function RelatedList({ ids }: { ids: readonly string[] }) {
  const { t } = useLocale();
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1">
      {ids.map((related) => {
        const [id, section] = related.split("#");
        const entry = DESIGN_SYSTEM_ENTRIES.find((other) => other.id === id);
        if (!entry) return null;
        const name = entryName(entry, t);
        return (
          <li key={related}>
            <Link
              href={designSystemHref(id, section && `#${section}`)}
              className="underline underline-offset-4"
            >
              {section ? `${name}: ${t(DOC_SECTIONS[section as DocSectionId])}` : name}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function AccessibilityNote({ text }: { text: MessageKey }) {
  const { t } = useLocale();
  return <p className="text-sm">{t(text)}</p>;
}

export function sectionsOf(doc: ComponentDoc, family = false): DocSectionId[] {
  return [
    ...(family ? (["family"] as const) : []),
    ...(doc.playground ? (["playground"] as const) : []),
    "preview",
    ...(doc.variants || doc.variantNotes ? (["variants"] as const) : []),
    ...(doc.states ? (["states"] as const) : []),
    ...(doc.anatomy ? (["anatomy"] as const) : []),
    ...(doc.guidelines ? (["guidelines"] as const) : []),
    ...(doc.position ? (["position"] as const) : []),
    ...(doc.writing ? (["writing"] as const) : []),
    "accessibility",
    ...(doc.props.length > 0 ? (["props"] as const) : []),
    ...(doc.related?.length ? (["related"] as const) : []),
  ];
}
