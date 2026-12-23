"use client";

import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { InlineEmptyScope } from "@/components/common/empty-state";
import { FormRowsVariant } from "@/components/common/form-rows";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import type { DismissGuard } from "@/components/ui/overlay-guard";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useLocale } from "@/lib/i18n";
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
  trigger,
  title,
  description,
  icon: Icon,
  state,
  footer,
  footerNote,
  cancel = true,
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
  trigger?: React.ReactNode;
  title: string;
  description?: string;
  icon?: PhosphorIcon;
  /** The record's status, a `StatusBadge` right after the title. */
  state?: React.ReactNode;
  /** What runs the task. The panel puts Cancel before it. */
  footer?: React.ReactNode;
  /** A consequence to read before acting, on its own line over the buttons. */
  footerNote?: React.ReactNode;
  /** `false` when nothing is being written: a result, a confirmation, a step back. */
  cancel?: boolean;
  className?: string;
  size?: "default" | "wide" | "expanded";
  /** For a short editor whose full-height panel would be mostly empty. */
  fitContent?: boolean;
  children: React.ReactNode;
} & DismissGuard) {
  const { t } = useLocale();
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
        <SheetHeader className="shrink-0 border-b px-(--inset-overlay) py-(--inset-surface) pr-12">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <SheetTitle className="heading-row flex min-w-0 items-center gap-2">
              {back && (
                <IconButton label={back.label} variant="ghost" onClick={back.onClick}>
                  <ArrowLeftIcon />
                </IconButton>
              )}
              {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" />}
              <span className="heading-label min-w-0 break-words">{title}</span>
            </SheetTitle>
            {state}
          </div>
          {description && (
            <SheetDescription className="max-h-[4.5rem] overflow-y-auto wrap-anywhere">
              {description}
            </SheetDescription>
          )}
        </SheetHeader>
        <div
          ref={bodyRef}
          className="relative min-h-0 flex-1 overscroll-contain overflow-y-auto p-(--inset-overlay)"
        >
          <InlineEmptyScope>
            {/* A portal keeps the context of the page: rows look the same in every panel. */}
            <FormRowsVariant value="grouped">{children}</FormRowsVariant>
          </InlineEmptyScope>
        </div>
        {footer && (
          <SheetFooter className="shrink-0 border-t px-(--inset-overlay) pt-(--inset-surface) pb-[calc(1rem+env(safe-area-inset-bottom))] flex-row flex-wrap items-center justify-end">
            {footerNote && <div className="w-full text-sm text-pretty">{footerNote}</div>}
            {cancel && (
              <SheetClose asChild>
                <Button type="button" variant="outline" disabled={pending}>
                  {t("cancel")}
                </Button>
              </SheetClose>
            )}
            {footer}
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
}
