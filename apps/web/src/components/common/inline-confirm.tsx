"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** docs/design-web.md § Is it a dialog at all? */
export function InlineConfirm({
  title,
  description,
  cancelLabel,
  confirmLabel,
  destructive = false,
  pending = false,
  variant = "box",
  active = true,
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
  variant?: "box" | "bar";
  /** Inactive, it keeps its geometry so swapping it in cannot resize its owner. */
  active?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  className?: string;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  // Browsers do not mark programmatic focus after a click as :focus-visible, so the ring is asked
  // for explicitly.
  const [initialFocus, setInitialFocus] = useState(false);
  // It can open under the requesting pointer; the buttons must not start in hover colour.
  const [pointerMoved, setPointerMoved] = useState(false);
  useEffect(() => {
    if (!active) return;
    setPointerMoved(false);
    cancelRef.current?.focus();
    setInitialFocus(true);
  }, [active]);

  return (
    <section
      aria-label={active ? title : undefined}
      aria-hidden={active ? undefined : true}
      inert={!active}
      data-slot="inline-confirm"
      onPointerMove={() => setPointerMoved(true)}
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4",
        variant === "box" && "rounded-surface border border-border bg-muted p-4",
        !active && "invisible",
        className,
      )}
    >
      <p className="text-foreground min-w-0 text-pretty text-sm">{description}</p>
      <div className="flex shrink-0 flex-wrap justify-end gap-2">
        <Button
          ref={cancelRef}
          type="button"
          variant="outline"
          disabled={pending}
          data-focus-visible={initialFocus || undefined}
          data-hover-armed={pointerMoved ? undefined : "false"}
          onBlur={() => setInitialFocus(false)}
          onClick={onCancel}
        >
          {cancelLabel}
        </Button>
        <Button
          type="button"
          variant={destructive ? "destructive" : "default"}
          loading={pending}
          data-hover-armed={pointerMoved ? undefined : "false"}
          onClick={onConfirm}
        >
          {confirmLabel}
        </Button>
      </div>
    </section>
  );
}
