"use client";

import { CopyIcon } from "@phosphor-icons/react/dist/csr/Copy";
import type { ReactNode } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { cn } from "@/lib/utils";

export function CopyValue({
  value,
  label,
  messages,
  className,
  children,
}: {
  value: string;
  /** Names what is copied. */
  label: string;
  /** Toast copy (R007). */
  messages: Parameters<typeof useCopyToClipboard>[0];
  className?: string;
  /** A shorter reading of the value. */
  children?: ReactNode;
}) {
  const copy = useCopyToClipboard(messages);
  return (
    <span className={cn("inline-flex max-w-full min-w-0 items-center gap-1", className)}>
      <span className="min-w-0 truncate font-mono tabular-nums">{children ?? value}</span>
      <IconButton
        variant="ghost"
        size="icon-xs"
        label={label}
        onClick={(event) => {
          event.stopPropagation();
          void copy(value);
        }}
      >
        <CopyIcon aria-hidden="true" className="size-4" />
      </IconButton>
    </span>
  );
}
