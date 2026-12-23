"use client";

import type { ReactNode } from "react";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Code, useComputedValue } from "./doc-kit";

/** The guides speak in pixels and milliseconds; the stylesheet in rem and seconds. */
const readable = (value: string) =>
  value
    .replace(
      /(?<![\w.])(\d{1,4}(?:\.\d{1,8})?|\.\d{1,8})rem\b/g,
      (_, rem) => `${Number(rem) * 16} px`,
    )
    .replace(/(\d)px\b/g, "$1 px")
    .replace(
      /(?<![\w.])(\d{1,4}(?:\.\d{1,8})?|\.\d{1,8})s\b/g,
      (_, seconds) => `${Math.round(Number(seconds) * 1000)} ms`,
    )
    .replace(/(\d)ms\b/g, "$1 ms");

/** A token's value as the stylesheet has it. */
export function TokenValue({ token }: { token: string }) {
  const [ref, value] = useComputedValue(token);
  return (
    <span ref={ref} className="text-muted-foreground tabular-nums">
      {readable(value)}
    </span>
  );
}

/** Resolves a length, `calc()` included, by measuring an element of that width. */
export function Pixels({
  length,
  children,
}: {
  length: string;
  children: (pixels: number) => ReactNode;
}) {
  const [ref, value] = useComputedValue("width");
  return (
    <>
      <span aria-hidden="true" className="absolute size-0 overflow-hidden">
        <span ref={ref} className="block" style={{ width: length }} />
      </span>
      {children(Number.parseFloat(value) || 0)}
    </>
  );
}

export function Note({ text, className }: { text: MessageKey; className?: string }) {
  const { t } = useLocale();
  return <p className={cn("type-meta max-w-prose text-pretty", className)}>{t(text)}</p>;
}

export interface TokenUse {
  token: string;
  utility: string;
  use: MessageKey;
}

function TokenText({ token, utility, use, value }: TokenUse & { value?: ReactNode }) {
  const { t } = useLocale();
  return (
    <div className="min-w-0 space-y-1 text-sm">
      <p>{t(use)}</p>
      <p className="flex flex-wrap gap-x-3 text-muted-foreground">
        <Code>{token}</Code>
        {utility !== token && <Code>{utility}</Code>}
      </p>
      {value}
    </div>
  );
}

/** One token: what it is for, its names, and the real thing that wears it. */
export function TokenExample({
  children,
  value,
  ...row
}: TokenUse & { value?: ReactNode; children: ReactNode }) {
  return (
    <li className="grid gap-3 py-5 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] md:gap-8">
      <TokenText {...row} value={value} />
      <div inert className="flex min-w-0 flex-wrap items-center gap-4">
        {children}
      </div>
    </li>
  );
}

export function TokenExamples({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-border/60 border-b border-border/60">{children}</ul>;
}

/** For a drawing that shows several tokens together, with their values. */
export function TokenKey({ rows }: { rows: readonly TokenUse[] }) {
  return (
    <ul className="grid gap-x-8 gap-y-4 md:grid-cols-2">
      {rows.map((row) => (
        <li key={row.token}>
          <TokenText {...row} />
        </li>
      ))}
    </ul>
  );
}
