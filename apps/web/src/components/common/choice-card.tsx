"use client";

import type { Icon } from "@phosphor-icons/react";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { type KeyboardEvent, type ReactNode, useId } from "react";
import { PlainButton } from "@/components/common/plain-button";
import { Spinner } from "@/components/common/spinner";
import { cn } from "@/lib/utils";

const NEXT_KEYS: Record<string, number> = {
  ArrowDown: 1,
  ArrowRight: 1,
  ArrowUp: -1,
  ArrowLeft: -1,
};

/**
 * A question answered by picking one `ChoiceCard` with `checked`. The arrow keys move
 * the answer like any radio group; the step's own primary acts on it.
 */
export function ChoiceGroup({
  label,
  labelledBy,
  className,
  children,
}: {
  label?: string;
  labelledBy?: string;
  className?: string;
  children: ReactNode;
}) {
  function move(event: KeyboardEvent<HTMLDivElement>) {
    const step = NEXT_KEYS[event.key];
    if (!step) return;
    const radios = [
      ...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)'),
    ];
    const at = radios.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    event.preventDefault();
    const target = radios[(at + step + radios.length) % radios.length];
    target.focus();
    target.click();
  }
  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-labelledby={labelledBy}
      className={className}
      onKeyDown={move}
    >
      {children}
    </div>
  );
}

/**
 * One answer to a question that is a decision, with its consequence beside it.
 * Without `checked` it acts at once (a caret shows it moves on); with it, it is a
 * radio and belongs in a `role="radiogroup"`.
 */
export function ChoiceCard({
  icon: ChoiceIcon,
  title,
  body,
  checked,
  disabled,
  loading = false,
  onSelect,
}: {
  icon: Icon;
  title: string;
  body: string;
  checked?: boolean;
  disabled?: boolean;
  loading?: boolean;
  onSelect: () => void;
}) {
  const id = useId();
  const radio = checked !== undefined;
  return (
    <PlainButton
      type="button"
      {...(radio ? { role: "radio", "aria-checked": checked } : {})}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-body`}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "button-interaction rounded-surface bg-card flex w-full items-center gap-4 border p-4 text-left transition-colors disabled:opacity-55",
        checked
          ? "border-primary bg-primary/10 ring-primary ring-1"
          : "enabled:hover:border-primary/50 enabled:hover:bg-accent",
      )}
    >
      <ChoiceIcon
        aria-hidden
        weight={checked ? "fill" : "duotone"}
        className="text-primary size-6 shrink-0"
      />
      <span className="min-w-0 flex-1">
        <span id={`${id}-title`} className="block font-medium">
          {title}
        </span>
        <span id={`${id}-body`} className="text-muted-foreground block text-sm text-pretty">
          {body}
        </span>
      </span>
      {loading ? (
        <Spinner className="size-4 shrink-0" />
      ) : radio ? null : (
        <CaretRightIcon aria-hidden className="text-muted-foreground size-4 shrink-0" />
      )}
    </PlainButton>
  );
}
