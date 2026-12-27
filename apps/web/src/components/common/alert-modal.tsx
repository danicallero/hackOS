"use client";

import { AlertDialog } from "radix-ui";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { scrimClass } from "@/components/ui/overlay-guard";
import { overlayVariants } from "@/components/ui/surface";
import { useFocusRestore } from "@/components/ui/use-focus-restore";
import { cn } from "@/lib/utils";

export function AlertModal({
  open,
  title,
  description,
  cancelLabel,
  confirmLabel,
  pending = false,
  busy = false,
  destructive = false,
  warning = false,
  onOpenChange,
  onConfirm,
  children,
  trigger,
  autoClose = false,
  reverseActions = false,
  secondaryAction,
}: {
  open?: boolean;
  title: string;
  description?: string;
  cancelLabel: string;
  confirmLabel: string;
  pending?: boolean;
  /** `secondaryAction` is running: nothing else can be pressed. */
  busy?: boolean;
  destructive?: boolean;
  /** Affects other people or a live event, and can be undone. */
  warning?: boolean;
  onOpenChange?: (open: boolean) => void;
  onConfirm: () => void;
  children?: React.ReactNode;
  trigger?: React.ReactNode;
  autoClose?: boolean;
  /**
   * Swaps the destructive action and Cancel for higher-stakes confirmations, where "confirm is on
   * the right" muscle memory is a risk.
   */
  reverseActions?: boolean;
  /** Another way to answer the question, at the start of the footer. */
  secondaryAction?: React.ReactNode;
}) {
  const locked = pending || busy;
  const focusRestore = useFocusRestore({});
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isOpen = open ?? uncontrolledOpen;
  // The caller clears its subject to close; the title must keep naming it while the dialog leaves.
  const [shown, setShown] = useState({ title, description });
  if (isOpen && (shown.title !== title || shown.description !== description)) {
    setShown({ title, description });
  }
  function changeOpen(next: boolean) {
    if (!next && locked) return;
    setUncontrolledOpen(next);
    onOpenChange?.(next);
  }

  const confirmButton = (
    <AlertDialog.Action asChild>
      <Button
        variant={destructive ? "destructive" : warning ? "warning" : "default"}
        disabled={locked}
        onClick={(event) => {
          if (!autoClose || locked) event.preventDefault();
          onConfirm();
        }}
        loading={pending}
      >
        {confirmLabel}
      </Button>
    </AlertDialog.Action>
  );

  return (
    <AlertDialog.Root open={isOpen} onOpenChange={changeOpen}>
      {trigger && <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>}
      <AlertDialog.Portal>
        <AlertDialog.Overlay
          data-slot="alert-dialog-overlay"
          className={scrimClass}
          onClick={(event) => {
            if (event.target === event.currentTarget) changeOpen(false);
          }}
        />
        <AlertDialog.Content
          {...focusRestore}
          data-slot="alert-dialog-content"
          {...(shown.description ? {} : { "aria-describedby": undefined })}
          className={cn(
            overlayVariants({ elevation: "modal" }),
            "fixed inset-0 z-overlay m-auto flex h-fit w-full min-w-0 flex-col max-w-[calc(100%-2rem)] max-h-[calc(100dvh-2rem)] overflow-visible border-border sm:max-w-(--modal-width-md)",
          )}
        >
          <div
            data-slot="alert-dialog-portal-container"
            className="pointer-events-none fixed inset-0 z-overlay"
          />
          <div className="relative grid min-h-0 min-w-0 gap-4 overflow-y-auto p-(--inset-overlay) [&>*]:min-w-0">
            <div className="space-y-2">
              <AlertDialog.Title className="type-section-title text-balance">
                {shown.title}
              </AlertDialog.Title>
              {shown.description && (
                <AlertDialog.Description className="text-muted-foreground text-pretty text-sm wrap-anywhere">
                  {shown.description}
                </AlertDialog.Description>
              )}
            </div>
            {children}
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              {secondaryAction && <div className="grid sm:mr-auto sm:block">{secondaryAction}</div>}
              {reverseActions && confirmButton}
              <AlertDialog.Cancel asChild>
                <Button variant="outline" disabled={locked}>
                  {cancelLabel}
                </Button>
              </AlertDialog.Cancel>
              {!reverseActions && confirmButton}
            </div>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
