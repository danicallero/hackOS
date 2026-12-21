"use client";

import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { IconButton } from "@/components/common/icon-button";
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
 * A focused editor that keeps its parent workspace visible on wide screens.
 * Use for a single record's settings or detail form; use Modal when the
 * decision blocks the underlying task, and a full route for deep workflows.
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
  children,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onCloseAutoFocus?: React.ComponentProps<typeof SheetContent>["onCloseAutoFocus"];
  onEscapeKeyDown?: React.ComponentProps<typeof SheetContent>["onEscapeKeyDown"];
  /**
   * Set while the body shows a subview of the record: a back control leads the
   * header. It is an icon button, so its accessible name is required.
   */
  back?: { onClick: () => void; label: string };
  bodyRef?: React.Ref<HTMLDivElement>;
  /** The app creator's header: the icon in a circle and no rule under the title. */
  openHeader?: boolean;
  trigger?: React.ReactNode;
  title: string;
  description?: string;
  icon?: PhosphorIcon;
  footer?: React.ReactNode;
  className?: string;
  /** Compact record / paired fields / editor with a live preview. */
  size?: "default" | "wide" | "expanded";
  /**
   * On desktop the panel ends with its content instead of the viewport, for a
   * short editor whose full-height panel would be mostly empty.
   */
  fitContent?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {trigger && (
        <div className="flex shrink-0 justify-end sm:ml-auto">
          <SheetTrigger asChild>{trigger}</SheetTrigger>
        </div>
      )}
      <SheetContent
        side="right"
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
          {/* The sheet's own semibold would override the display weight of section titles. */}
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
        <div ref={bodyRef} className="min-h-0 flex-1 overscroll-contain overflow-y-auto p-5">
          {children}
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
