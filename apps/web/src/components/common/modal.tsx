"use client";

import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { InlineEmptyScope } from "@/components/common/empty-state";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { DismissGuard } from "@/components/ui/overlay-guard";
import { HoverHint } from "@/components/ui/tooltip";

import { cn } from "@/lib/utils";

const SIZES = {
  sm: "sm:max-w-(--modal-width-sm)",
  md: "sm:max-w-(--modal-width-md)",
  lg: "sm:max-w-(--modal-width-lg)",
  xl: "sm:max-w-(--modal-width-xl)",
} as const;

export function Modal({
  open,
  onOpenChange,
  onKeyDown,
  trigger,
  title,
  description,
  icon: Icon,
  size = "md",
  footer,
  headerActions,
  headerNavigation,
  floatingContent,
  floatingFocus = true,
  pending = false,
  dirty,
  className,
  children,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onKeyDown?: React.ComponentProps<typeof DialogContent>["onKeyDown"];
  trigger?: React.ReactNode;
  title: string;
  description?: string;
  icon?: PhosphorIcon;
  size?: keyof typeof SIZES;
  footer?: React.ReactNode;
  /** H13: controls that must stay put while the body scrolls; in header flow on small screens. */
  headerActions?: React.ReactNode;
  headerNavigation?: React.ReactNode;
  /** Rendered in the dialog portal, outside the scrollable surface. */
  floatingContent?: React.ReactNode;
  /** Lets detached content take focus without Radix's modal trap. */
  floatingFocus?: boolean;
  className?: string;
  children?: React.ReactNode;
} & DismissGuard) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next || !pending) onOpenChange?.(next);
      }}
      modal={!(floatingContent && floatingFocus)}
    >
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent
        onKeyDown={onKeyDown}
        pending={pending}
        dirty={dirty}
        className={cn(SIZES[size], className)}
        floatingContent={floatingContent}
        floatingFocus={floatingFocus}
      >
        <DialogHeader className="shrink-0 text-left">
          <div
            className={cn(
              "min-w-0 space-y-(--space-related) pr-10",
              headerActions && "sm:pr-64",
              headerNavigation && "max-sm:pr-0 max-[360px]:pt-10",
            )}
          >
            <DialogTitle
              className={cn(
                "heading-row flex min-w-0 items-center gap-2",
                headerNavigation && "min-[361px]:max-sm:pr-32",
              )}
            >
              {Icon && <Icon className="text-muted-foreground size-5 shrink-0" />}
              <HoverHint text={title} whenCut>
                <span
                  className={cn(
                    "heading-label min-w-0 break-words",
                    headerNavigation && "max-sm:truncate max-sm:[text-box:normal]",
                  )}
                >
                  {title}
                </span>
              </HoverHint>
            </DialogTitle>
            {description && (
              <DialogDescription className={cn("break-words", headerActions && "text-left")}>
                {description}
              </DialogDescription>
            )}
          </div>
          {headerNavigation && (
            <div className="absolute top-3 right-12 flex items-center gap-1 sm:hidden">
              {headerNavigation}
            </div>
          )}
          {headerActions && (
            <div className="flex flex-wrap items-center gap-1 pt-1 sm:absolute sm:top-3 sm:right-12 sm:max-w-[calc(100%-3.75rem)] sm:justify-end sm:gap-1 sm:pt-0">
              {headerActions}
            </div>
          )}
        </DialogHeader>
        {/* The vertical bleed keeps a field's focus ring inside the scroll clip. */}
        <div className="relative -mx-(--inset-overlay) -my-1 min-h-0 flex-1 overscroll-contain overflow-y-auto px-(--inset-overlay) py-1">
          <InlineEmptyScope>{children}</InlineEmptyScope>
        </div>
        {footer && <DialogFooter className="shrink-0">{footer}</DialogFooter>}
      </DialogContent>
    </Dialog>
  );
}
