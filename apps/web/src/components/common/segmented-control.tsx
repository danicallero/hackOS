"use client";

import type { Icon } from "@phosphor-icons/react";
import { useEffect, useId, useRef } from "react";
import { useSlidingMark } from "@/hooks/use-sliding-mark";
import { cn } from "@/lib/utils";

interface SegmentedOption<V extends string> {
  value: V;
  label: React.ReactNode;
  /** Stands for the label on a phone, where the control shares the search's row. */
  icon?: Icon;
}

/**
 * docs/design/ui-standard.md §3: changes how data is shown, never which data. Native radios give arrow
 * keys, Tab stops and announcements, with no panels for `aria-controls` to dangle on.
 */
export function SegmentedControl<V extends string>({
  label,
  value,
  onValueChange,
  items,
  disabled = false,
  className,
}: {
  label: string;
  value: V;
  onValueChange: (value: V) => void;
  items: readonly SegmentedOption<V>[];
  disabled?: boolean;
  className?: string;
}) {
  const name = useId();
  const listRef = useRef<HTMLFieldSetElement | null>(null);
  useSlidingMark(listRef, "label:has(:checked)", "::before");

  // biome-ignore lint/correctness/useExhaustiveDependencies: the selection changing is what scrolls it into view
  useEffect(() => {
    const list = listRef.current;
    const active = list?.querySelector<HTMLElement>("label:has(:checked)");
    if (!list || !active || list.scrollWidth <= list.clientWidth) return;
    const left = active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2;
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth";
    list.scrollTo({ left: Math.max(0, left), behavior });
  }, [value]);

  return (
    <fieldset
      ref={listRef}
      data-slot="segmented-control"
      disabled={disabled}
      className={cn(
        "inline-flex h-control w-fit max-w-full min-w-0 items-center justify-start gap-1 overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-surface border-0 bg-muted p-1 text-muted-foreground scrollbar-none disabled:opacity-50 disabled:[&_label]:cursor-not-allowed [&::-webkit-scrollbar]:hidden",
        className,
      )}
    >
      <legend className="sr-only">{label}</legend>
      {items.map((item) => (
        <label
          key={item.value}
          className="relative isolate inline-flex h-full min-h-0 flex-none cursor-pointer items-center justify-center gap-(--space-related) rounded-mark border border-transparent px-2 py-1 type-label whitespace-nowrap text-foreground/60 transition-[color,box-shadow] before:absolute before:-inset-px before:-z-1 before:rounded-mark hover:text-foreground has-[:checked]:before:bg-background has-[:checked]:text-foreground has-[:checked]:before:shadow-floating has-[:focus-visible]:border-ring has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50 dark:text-muted-foreground dark:hover:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
        >
          <input
            type="radio"
            name={name}
            value={item.value}
            checked={item.value === value}
            onChange={() => onValueChange(item.value)}
            className="sr-only"
          />
          {item.icon ? (
            <>
              <item.icon aria-hidden="true" className="md:hidden" />
              <span className="max-md:sr-only">{item.label}</span>
            </>
          ) : (
            item.label
          )}
        </label>
      ))}
    </fieldset>
  );
}
