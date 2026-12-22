"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FieldRow, Row, RowGroup } from "@/components/common/form-rows";
import { SegmentedControl } from "@/components/common/segmented-control";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useIsMobile } from "@/hooks/use-mobile";
import { DESIGN_SYSTEM_ENTRIES, type DesignSystemEntry } from "@/lib/design-system-registry";
import { type MessageKey, useLocale } from "@/lib/i18n";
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
    return (
      <FieldRow id={id} label={row.name}>
        <Switch id={id} checked={value} onCheckedChange={onChange} />
      </FieldRow>
    );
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
        variant="ghost"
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
      className={cn(
        "flex flex-wrap items-center gap-4 rounded-surface border bg-background p-6",
        className,
      )}
    >
      {children}
    </div>
  );
}

export interface Guideline {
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
    <div className="min-w-0 space-y-3 rounded-surface border p-4">
      <StatusBadge tone={tone}>
        {t(tone === "success" ? "designSystemDo" : "designSystemDont")}
      </StatusBadge>
      {demo && <div className="flex flex-wrap items-center gap-3">{demo}</div>}
      <p className="text-sm">{t(text)}</p>
    </div>
  );
}

export function DoDont({ items }: { items: readonly Guideline[] }) {
  return (
    <div className="space-y-4">
      {items.map((item) => (
        <div key={item.do.text} className="grid gap-4 md:grid-cols-2">
          <Verdict tone="success" {...item.do} />
          <Verdict tone="danger" {...item.dont} />
        </div>
      ))}
    </div>
  );
}

export const DOC_SECTIONS = {
  playground: "designSystemSecPlayground",
  preview: "designSystemSecPreview",
  variants: "designSystemSecVariants",
  states: "designSystemSecStates",
  props: "designSystemSecProps",
  guidelines: "designSystemSecGuidelines",
  accessibility: "designSystemSecAccessibility",
  related: "designSystemSecRelated",
} as const satisfies Record<string, MessageKey>;

export type DocSectionId = keyof typeof DOC_SECTIONS;

export function DocSection({
  id,
  title,
  children,
}: {
  id: string;
  title: MessageKey;
  children: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-6 space-y-3">
      <h2 id={`${id}-heading`} className="type-section-title border-b pb-2">
        {t(title)}
      </h2>
      {children}
    </section>
  );
}

export function MatrixRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid items-center gap-x-4 gap-y-2 sm:grid-cols-[8rem_1fr]">
      <span className="type-meta">{label}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

export interface VariantNote {
  label: string;
  text: MessageKey;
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
  /** "<Name> is used to …": one sentence, present tense. */
  purpose: MessageKey;
  /** Names the alternative too. */
  usage?: MessageKey;
  accessibility: MessageKey;
  preview: ReactNode;
  /** The live example whose props the reader changes; its controls come from `props`. */
  playground?: (values: PlaygroundValues) => ReactNode;
  variantNotes?: readonly VariantNote[];
  related?: readonly string[];
  variants?: ReactNode;
  states?: ReactNode;
  props: readonly PropRow[];
  guidelines?: readonly Guideline[];
}

export function ComponentPage({ doc }: { doc: ComponentDoc }) {
  return (
    <div className="space-y-8">
      {doc.usage && <UsageNote text={doc.usage} />}
      {doc.playground && (
        <DocSection id="playground" title={DOC_SECTIONS.playground}>
          <Playground rows={doc.props} render={doc.playground} />
        </DocSection>
      )}
      <DocSection id="preview" title={DOC_SECTIONS.preview}>
        {doc.preview}
      </DocSection>
      {(doc.variants || doc.variantNotes) && (
        <DocSection id="variants" title={DOC_SECTIONS.variants}>
          {doc.variantNotes && <VariantList notes={doc.variantNotes} />}
          {doc.variants}
        </DocSection>
      )}
      {doc.states && (
        <DocSection id="states" title={DOC_SECTIONS.states}>
          {doc.states}
        </DocSection>
      )}
      {doc.props.length > 0 && (
        <DocSection id="props" title={DOC_SECTIONS.props}>
          <PropsTable rows={doc.props} />
        </DocSection>
      )}
      {doc.guidelines && (
        <DocSection id="guidelines" title={DOC_SECTIONS.guidelines}>
          <DoDont items={doc.guidelines} />
        </DocSection>
      )}
      <DocSection id="accessibility" title={DOC_SECTIONS.accessibility}>
        <AccessibilityNote text={doc.accessibility} />
      </DocSection>
      {doc.related && doc.related.length > 0 && (
        <DocSection id="related" title={DOC_SECTIONS.related}>
          <RelatedList ids={doc.related} />
        </DocSection>
      )}
    </div>
  );
}

function UsageNote({ text }: { text: MessageKey }) {
  const { t } = useLocale();
  return <p className="max-w-prose text-pretty">{t(text)}</p>;
}

function VariantList({ notes }: { notes: readonly VariantNote[] }) {
  const { t } = useLocale();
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
      {DESIGN_SYSTEM_ENTRIES.filter((entry) => ids.includes(entry.id)).map((entry) => (
        <li key={entry.id}>
          <Link href={designSystemHref(entry.id)} className="underline underline-offset-4">
            {entryName(entry, t)}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function AccessibilityNote({ text }: { text: MessageKey }) {
  const { t } = useLocale();
  return <p className="text-sm">{t(text)}</p>;
}

export function sectionsOf(doc: ComponentDoc): DocSectionId[] {
  return [
    ...(doc.playground ? (["playground"] as const) : []),
    "preview",
    ...(doc.variants || doc.variantNotes ? (["variants"] as const) : []),
    ...(doc.states ? (["states"] as const) : []),
    ...(doc.props.length > 0 ? (["props"] as const) : []),
    ...(doc.guidelines ? (["guidelines"] as const) : []),
    "accessibility",
    ...(doc.related?.length ? (["related"] as const) : []),
  ];
}
