"use client";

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
import { type MessageKey, useLocale } from "@/lib/i18n";

/** Re-reads every live value when the theme class on <html> changes. */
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

/**
 * The value the browser resolves for a property of the element the returned ref
 * is put on: a CSS property name in camelCase, or a custom property (`--x`).
 * Reading the rendered element keeps the page true to the stylesheet.
 */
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
      String(
        name.startsWith("--")
          ? style.getPropertyValue(name)
          : ((style as unknown as Record<string, string>)[name] ?? ""),
      ).trim();
    setValue(key.split(",").map(read).join(" · "));
  }, [key, theme]);
  return [ref, value] as const;
}

export function Code({ children }: { children: ReactNode }) {
  return <code className="font-mono text-[0.8125rem] break-all">{children}</code>;
}

/** An element carrying a token's utility class, with the value the browser resolves for it. */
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

/** Columns of a token table: the sample cells, then the name and the utility class. */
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
}

/** Props of a component, with their values taken from typed constants beside the component. */
export function PropsTable({ rows }: { rows: readonly PropRow[] }) {
  return (
    <TokenTable columns={["designSystemColProp", "designSystemColType", "designSystemColDefault"]}>
      {rows.map((row) => (
        <TableRow key={row.name}>
          <TableCell>
            <Code>{row.name}</Code>
          </TableCell>
          <TableCell>
            <Code>{row.type}</Code>
          </TableCell>
          <TableCell>{row.default ? <Code>{row.default}</Code> : "—"}</TableCell>
        </TableRow>
      ))}
    </TokenTable>
  );
}

/** A live preview on the page canvas. */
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

/** The fixed sections every component page has, in the order of the "On this page" list. */
export const DOC_SECTIONS = {
  preview: "designSystemSecPreview",
  variants: "designSystemSecVariants",
  states: "designSystemSecStates",
  props: "designSystemSecProps",
  guidelines: "designSystemSecGuidelines",
  accessibility: "designSystemSecAccessibility",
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

/** A labelled row of one matrix: a heading, then what it holds. */
export function MatrixRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid items-center gap-x-4 gap-y-2 sm:grid-cols-[8rem_1fr]">
      <span className="type-meta">{label}</span>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

export interface ComponentDoc {
  /** One line saying what the component is for. */
  purpose: MessageKey;
  accessibility: MessageKey;
  preview: ReactNode;
  variants?: ReactNode;
  states?: ReactNode;
  props: readonly PropRow[];
  guidelines?: readonly Guideline[];
}

/** One fixed anatomy for every component page (Primer-style): purpose, preview, variants, states, props, guidelines, accessibility. */
export function ComponentPage({ doc }: { doc: ComponentDoc }) {
  return (
    <div className="space-y-8">
      <DocSection id="preview" title={DOC_SECTIONS.preview}>
        {doc.preview}
      </DocSection>
      {doc.variants && (
        <DocSection id="variants" title={DOC_SECTIONS.variants}>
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
    </div>
  );
}

function AccessibilityNote({ text }: { text: MessageKey }) {
  const { t } = useLocale();
  return <p className="text-sm">{t(text)}</p>;
}

/** The sections a component page shows, for the "On this page" list. */
export function sectionsOf(doc: ComponentDoc): DocSectionId[] {
  return [
    "preview",
    ...(doc.variants ? (["variants"] as const) : []),
    ...(doc.states ? (["states"] as const) : []),
    "props",
    ...(doc.guidelines ? (["guidelines"] as const) : []),
    "accessibility",
  ];
}
