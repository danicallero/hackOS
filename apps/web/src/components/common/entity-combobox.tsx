"use client";

// Type-ahead combobox over an already-loaded, in-memory option list — for
// pickers like "enterprise" or "activity" where the full set is small enough
// to fetch once but too long to scan as a flat native <select> (H43, H26).
// Filters client-side via cmdk's built-in fuzzy match. For a picker backed by
// a paginated/server-searched endpoint instead, use UserPicker's pattern.

import { useState } from "react";
import { ComboboxItem, ComboboxShell } from "@/components/common/combobox-shell";
import { CommandGroup } from "@/components/ui/command";
import { useLocale } from "@/lib/i18n";

export function EntityCombobox<T>({
  options,
  value,
  onChange,
  getId,
  getLabel,
  disabled,
  className,
  placeholder,
  searchPlaceholder,
  emptyText,
  id,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
}: {
  options: T[];
  /** Selected option id as a string, or "" when unset. */
  value: string;
  onChange: (value: string) => void;
  /** Extracts the id `value` compares against, from an option. */
  getId: (option: T) => string | number;
  /** Extracts the display/searchable text for an option. */
  getLabel: (option: T) => string;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  id?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => String(getId(option)) === value) ?? null;

  return (
    <ComboboxShell
      open={open}
      onOpenChange={setOpen}
      label={selected ? getLabel(selected) : null}
      placeholder={placeholder ?? t("typeToFilterEllipsis")}
      searchPlaceholder={searchPlaceholder ?? t("typeToFilterEllipsis")}
      empty={emptyText ?? t("noMatchingResultsPeriod")}
      clientFilter
      disabled={disabled}
      className={className}
      id={id}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
    >
      <CommandGroup>
        {options.map((option) => {
          const optionId = String(getId(option));
          return (
            <ComboboxItem
              key={optionId}
              selected={optionId === value}
              value={`${optionId} ${getLabel(option)}`}
              onSelect={() => {
                onChange(optionId);
                setOpen(false);
              }}
            >
              {getLabel(option)}
            </ComboboxItem>
          );
        })}
      </CommandGroup>
    </ComboboxShell>
  );
}
