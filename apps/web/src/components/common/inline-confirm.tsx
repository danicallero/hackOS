"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Confirms an irreversible action from inside a dialog or side panel, where a
 * second dialog would stack on the first (docs/design-web.md § Is it a dialog at
 * all?). `box` floats over the body it interrupts; `bar` takes the place of a
 * footer's actions without a frame of its own.
 */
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
  /** Inactive, it keeps its geometry hidden so swapping it in cannot resize its owner. */
  active?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  className?: string;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  // Focus moves here programmatically after a menu or button click, which
  // browsers do not mark :focus-visible, so the ring is asked for explicitly.
  const [initialFocus, setInitialFocus] = useState(false);
  // The confirmation can open right under the pointer that requested it; the
  // buttons must not greet it already in their hover colour.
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
