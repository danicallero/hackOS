"use client";

import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { surfaceVariants } from "@/components/ui/surface";
import { cn } from "@/lib/utils";

const FOCUSABLE = "button:not(:disabled), a[href], input:not(:disabled)";

/**
 * The control that opened it is often replaced by it and comes back as a new element, so focus
 * goes to whatever takes this place (H72).
 */
function useReturnFocus(section: RefObject<HTMLElement | null>, active: boolean) {
  const opener = useRef<Element | null>(null);
  const place = useRef<{ parent: Element | null; previous: Element | null } | null>(null);
  useLayoutEffect(() => {
    if (!active) return;
    const element = section.current;
    opener.current = document.activeElement;
    return () => {
      place.current = {
        parent: element?.parentElement ?? null,
        previous: element?.previousElementSibling ?? null,
      };
    };
  }, [active, section]);
  useEffect(() => {
    if (!active) return;
    const element = section.current;
    return () => {
      const { parent, previous } = place.current ?? {};
      const focused = document.activeElement;
      // Focus that already moved elsewhere was moved on purpose.
      if (!parent?.isConnected || !(focused?.contains(parent) || element?.contains(focused)))
        return;
      const replacement = previous?.isConnected
        ? previous.nextElementSibling
        : parent.firstElementChild;
      const target =
        opener.current?.isConnected && opener.current.matches(FOCUSABLE)
          ? opener.current
          : replacement?.matches(FOCUSABLE)
            ? replacement
            : replacement?.querySelector(FOCUSABLE);
      if (target instanceof HTMLElement) target.focus({ preventScroll: true });
    };
  }, [active, section]);
}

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
  const sectionRef = useRef<HTMLElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useReturnFocus(sectionRef, active);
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
  const cancel = useRef({ pending, onCancel });
  cancel.current = { pending, onCancel };
  // On `window` it runs before the dialog or panel around it, which would close instead.
  useEffect(() => {
    if (!active) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape" || cancel.current.pending) return;
      if (!sectionRef.current?.contains(document.activeElement)) return;
      event.preventDefault();
      event.stopPropagation();
      cancel.current.onCancel();
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active]);

  return (
    <section
      ref={sectionRef}
      aria-label={active ? title : undefined}
      aria-hidden={active ? undefined : true}
      inert={!active}
      data-slot="inline-confirm"
      onPointerMove={() => setPointerMoved(true)}
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4",
        variant === "box" && [surfaceVariants({ padding: "compact" }), "bg-muted"],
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
