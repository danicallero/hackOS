"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Confirms an irreversible action from inside a dialog or side panel, where a
 * second dialog would stack on the first (docs/DESIGN.md § Is it a dialog at
 * all?).
 */
export function InlineConfirm({
  title,
  description,
  cancelLabel,
  confirmLabel,
  destructive = false,
  pending = false,
  onCancel,
  onConfirm,
  className,
}: {
  title: string;
  description: string;
  cancelLabel: string;
  confirmLabel: string;
  destructive?: boolean;
  pending?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  className?: string;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  return (
    <section
      aria-label={title}
      className={cn(
        "flex flex-col gap-3 rounded-surface border border-border bg-muted/40 p-4",
        className,
      )}
    >
      <p className="text-foreground text-sm">{description}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          ref={cancelRef}
          type="button"
          variant="outline"
          disabled={pending}
          onClick={onCancel}
        >
          {cancelLabel}
        </Button>
        <Button
          type="button"
          variant={destructive ? "destructive" : "default"}
          loading={pending}
          onClick={onConfirm}
        >
          {confirmLabel}
        </Button>
      </div>
    </section>
  );
}
