"use client";

import type { ComponentProps, ReactElement } from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  ariaKeyShortcuts,
  formatShortcut,
  SHORTCUTS,
  type ShortcutId,
  useIsApplePlatform,
} from "@/lib/shortcuts";
import { cn } from "@/lib/utils";

/** #1182, docs/design-web.md § Keyboard shortcuts */
export function ShortcutKbd({
  shortcut,
  className,
  ...props
}: ComponentProps<"kbd"> & { shortcut: ShortcutId }) {
  const apple = useIsApplePlatform();
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-control border bg-muted px-1 font-sans text-xs leading-none font-medium text-foreground select-none",
        "in-data-[slot=tooltip-content]:border-background/20 in-data-[slot=tooltip-content]:bg-background/10 in-data-[slot=tooltip-content]:text-background",
        className,
      )}
      {...props}
    >
      {formatShortcut(SHORTCUTS[shortcut], apple)}
    </kbd>
  );
}

/**
 * Sets `aria-keyshortcuts` from the registry. The tooltip includes the label only when the
 * control's visible text does not name it.
 */
export function ShortcutTooltip({
  shortcut,
  label,
  side,
  hidden,
  children,
}: {
  shortcut: ShortcutId;
  label?: string;
  side?: ComponentProps<typeof TooltipContent>["side"];
  hidden?: boolean;
  children: ReactElement;
}) {
  const apple = useIsApplePlatform();
  // Self-provided, as in upstream shadcn, so shared controls work in any tree.
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild aria-keyshortcuts={ariaKeyShortcuts(SHORTCUTS[shortcut], apple)}>
          {children}
        </TooltipTrigger>
        <TooltipContent side={side} hidden={hidden} className="flex items-center gap-2">
          {label}
          <ShortcutKbd shortcut={shortcut} />
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
