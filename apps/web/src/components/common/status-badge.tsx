"use client";

import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { InfoIcon } from "@phosphor-icons/react/dist/csr/Info";
import { RecordIcon } from "@phosphor-icons/react/dist/csr/Record";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { XCircleIcon } from "@phosphor-icons/react/dist/csr/XCircle";
import { createContext, useContext } from "react";
import { TONE_ICON, TONE_WASH, type Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";

/** docs/ui-standard.md §3: only `PageHeader` provides it, so no caller chooses the look. */
export const ContainedStatusContext = createContext(false);

const TONE_MARK: Record<Exclude<Tone, "neutral">, PhosphorIcon> = {
  success: CheckCircleIcon,
  warning: WarningCircleIcon,
  danger: XCircleIcon,
  info: InfoIcon,
  brand: RecordIcon,
};

/** docs/ui-standard.md §3: neutral has no mark, since one on every resting state says nothing. */
export function StatusBadge({
  tone = "neutral",
  icon,
  children,
  className,
}: {
  tone?: Tone;
  /** Takes the tone's color unless it sets its own. */
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  const contained = useContext(ContainedStatusContext);
  const Mark = tone === "neutral" ? null : TONE_MARK[tone];
  const mark = icon ?? (Mark && <Mark aria-hidden="true" weight="fill" />);
  return (
    <span
      data-slot="status-badge"
      data-tone={tone}
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-normal",
        contained
          ? cn(
              "max-w-full gap-1 rounded-mark px-1.5 py-[0.28125rem] font-sans type-label leading-none",
              TONE_WASH[tone],
            )
          : "text-sm",
        mark ? "text-foreground" : "text-muted-foreground",
        className,
      )}
    >
      {mark && (
        <span
          className={cn(
            "inline-flex shrink-0 [&>svg]:size-3.5",
            contained && "-my-1",
            TONE_ICON[tone],
          )}
        >
          {mark}
        </span>
      )}
      <span className="self-baseline">{children}</span>
    </span>
  );
}

/**
 * docs/ui-standard.md §3: in rows drawn by hand, the status keeps a column of its own whose left
 * edge is the same on every row.
 */
export function RowStatus({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      data-slot="row-status"
      className={cn("flex w-28 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 sm:w-36", className)}
    >
      {children}
    </span>
  );
}
