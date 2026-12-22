"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { StatusBadge } from "@/components/common/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DESIGN_SYSTEM_ENTRIES } from "@/lib/design-system-registry";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { designSystemHref } from "./samples";

function entryNameOf(id: string) {
  const entry = DESIGN_SYSTEM_ENTRIES.find((item) => item.id === id);
  return entry?.name ?? id;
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
const COLOUR_FUNCTION = /^(color|oklch|oklab|lab|lch|hsl|hwb|rgba?)\(/;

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
  return <code className="font-mono text-[0.8125rem] break-all">{children}</code>;
}

export function Sample({
  className,
  style,
  prop,
  dark,
  children,
}: {
  className?: string;
  style?: React.CSSProperties;
  prop: string | readonly string[];
  dark?: boolean;
  children?: ReactNode;
}) {
  const [ref, value] = useComputedValue(prop);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className={dark ? "dark inline-flex shrink-0" : "inline-flex shrink-0"}>
        <div ref={ref} className={className} style={style}>
          {children}
        </div>
      </div>
      <span className="min-w-0 text-muted-foreground">
        <Code>{value || "—"}</Code>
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
    <div className="overflow-x-auto">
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
    </div>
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
}

function PropsRows({ rows }: { rows: readonly PropRow[] }) {
  const { t } = useLocale();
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
          <TableCell className="align-top">
            <Code>{row.name}</Code>
            {row.required && (
              <span className="type-meta ml-2 text-destructive">{t("designSystemRequired")}</span>
            )}
          </TableCell>
          <TableCell className="align-top">
            <Code>{row.type}</Code>
          </TableCell>
          <TableCell className="align-top">
            {row.default ? <Code>{row.default}</Code> : "—"}
          </TableCell>
          <TableCell className="min-w-56 align-top whitespace-normal text-pretty">
            {t(row.description)}
          </TableCell>
        </TableRow>
      ))}
    </TokenTable>
  );
}

export function PropsTable({ rows }: { rows: readonly PropRow[] }) {
  return <PropsRows rows={rows} />;
}

export function Preview({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`flex flex-wrap items-center gap-4 rounded-surface border bg-shell p-6 ${className}`}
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
      <h3 id={`${id}-heading`} className="type-section-title border-b pb-2">
        {t(title)}
      </h3>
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
      <DocSection id="preview" title={DOC_SECTIONS.preview}>
        {doc.preview}
      </DocSection>
      {doc.variants && (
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
      <DocSection id="props" title={DOC_SECTIONS.props}>
        <PropsTable rows={doc.props} />
      </DocSection>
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
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1">
      {ids.map((id) => (
        <li key={id}>
          <Link href={designSystemHref(id)} className="underline underline-offset-4">
            {entryNameOf(id)}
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
    "preview",
    ...(doc.variants ? (["variants"] as const) : []),
    ...(doc.states ? (["states"] as const) : []),
    "props",
    ...(doc.guidelines ? (["guidelines"] as const) : []),
    "accessibility",
    ...(doc.related?.length ? (["related"] as const) : []),
  ];
}
