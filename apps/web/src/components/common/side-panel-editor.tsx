"use client";

import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { InlineEmptyScope } from "@/components/common/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import type { DismissGuard } from "@/components/ui/overlay-guard";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

/**
 * For a single record's form; use Modal when the decision blocks the task and a route for deep
 * workflows.
 */
export function SidePanelEditor({
  open,
  onOpenChange,
  onCloseAutoFocus,
  onEscapeKeyDown,
  back,
  bodyRef,
  openHeader = false,
  trigger,
  title,
  description,
  icon: Icon,
  footer,
  className,
  size = "default",
  fitContent = false,
  pending = false,
  dirty,
  children,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onCloseAutoFocus?: React.ComponentProps<typeof SheetContent>["onCloseAutoFocus"];
  onEscapeKeyDown?: React.ComponentProps<typeof SheetContent>["onEscapeKeyDown"];
  /** Set on a subview of the record; the back control is icon-only, so it needs a name. */
  back?: { onClick: () => void; label: string };
  bodyRef?: React.Ref<HTMLDivElement>;
  openHeader?: boolean;
  trigger?: React.ReactNode;
  title: string;
  description?: string;
  icon?: PhosphorIcon;
  footer?: React.ReactNode;
  className?: string;
  size?: "default" | "wide" | "expanded";
  /** For a short editor whose full-height panel would be mostly empty. */
  fitContent?: boolean;
  children: React.ReactNode;
} & DismissGuard) {
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (next || !pending) onOpenChange?.(next);
      }}
    >
      {trigger && (
        <div className="flex shrink-0 justify-end sm:ml-auto">
          <SheetTrigger asChild>{trigger}</SheetTrigger>
        </div>
      )}
      <SheetContent
        side="right"
        pending={pending}
        dirty={dirty}
        onCloseAutoFocus={onCloseAutoFocus}
        onEscapeKeyDown={onEscapeKeyDown}
        className={cn(
          "gap-0 p-0",
          size === "wide" && "sm:w-[min(var(--editor-width-wide),calc(100vw-1.5rem))]",
          size === "expanded" && "sm:w-[min(var(--editor-width-expanded),calc(100vw-1.5rem))]",
          fitContent && "sm:bottom-auto sm:h-auto sm:max-h-[calc(100dvh-1.5rem)]",
          className,
        )}
      >
        <SheetHeader className={cn("shrink-0 px-5 py-4 pr-12", openHeader ? "pb-0" : "border-b")}>
          {/* The sheet's semibold would override the display weight of section titles. */}
          <SheetTitle className="type-section-title heading-row flex items-center gap-2 font-(weight:--font-weight-section-title)">
            {back && (
              <IconButton label={back.label} variant="ghost" onClick={back.onClick}>
                <ArrowLeftIcon className="size-4" />
              </IconButton>
            )}
            {Icon &&
              (openHeader ? (
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted">
                  <Icon className="size-5" />
                </span>
              ) : (
                <Icon className="size-4 shrink-0 text-muted-foreground" />
              ))}
            <span className="heading-label min-w-0 break-words">{title}</span>
          </SheetTitle>
          {description && (
            <SheetDescription className="max-h-[4.5rem] overflow-y-auto wrap-anywhere">
              {description}
            </SheetDescription>
          )}
        </SheetHeader>
        <div
          ref={bodyRef}
          className="relative min-h-0 flex-1 overscroll-contain overflow-y-auto p-5"
        >
          <InlineEmptyScope>{children}</InlineEmptyScope>
        </div>
        {footer && (
          <SheetFooter className="shrink-0 border-t px-5 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] flex-row flex-wrap items-center justify-end">
            {footer}
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
}
