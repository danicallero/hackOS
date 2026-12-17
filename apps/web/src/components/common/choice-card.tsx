"use client";

import type { Icon } from "@phosphor-icons/react";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { useId } from "react";
import { Spinner } from "@/components/common/spinner";
import { cn } from "@/lib/utils";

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
    <button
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
    </button>
  );
}
