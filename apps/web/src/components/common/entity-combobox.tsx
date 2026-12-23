"use client";

// H43, H26: for sets small enough to fetch once; for server-searched endpoints follow UserPicker.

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
  noneLabel,
  id,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  "aria-required": ariaRequired,
}: {
  options: T[];
  /** "" when unset. */
  value: string;
  onChange: (value: string) => void;
  getId: (option: T) => string | number;
  getLabel: (option: T) => string;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  /** Names the empty answer of an optional field and lists it first, so a choice can be undone. */
  noneLabel?: string;
  id?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  "aria-required"?: boolean;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => String(getId(option)) === value) ?? null;

  return (
    <ComboboxShell
      open={open}
      onOpenChange={setOpen}
      label={selected ? getLabel(selected) : null}
      placeholder={placeholder ?? noneLabel ?? t("typeToFilterEllipsis")}
      searchPlaceholder={searchPlaceholder ?? t("typeToFilterEllipsis")}
      empty={emptyText ?? t("noMatchingResultsPeriod")}
      clientFilter
      disabled={disabled}
      className={className}
      id={id}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      aria-invalid={ariaInvalid}
      aria-required={ariaRequired}
    >
      <CommandGroup>
        {noneLabel && (
          <ComboboxItem
            selected={value === ""}
            value={noneLabel}
            onSelect={() => {
              onChange("");
              setOpen(false);
            }}
          >
            {noneLabel}
          </ComboboxItem>
        )}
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
