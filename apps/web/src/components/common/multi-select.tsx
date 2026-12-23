"use client";

import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useState } from "react";
import { ComboboxAnchor, ComboboxShell, ComboboxTrigger } from "@/components/common/combobox-shell";
import { CountChip } from "@/components/common/count-chip";
import { PlainButton } from "@/components/common/plain-button";
import { CommandGroup, CommandItem } from "@/components/ui/command";
import { focusRing, selectChevron } from "@/components/ui/field-styles";
import { FieldTrigger } from "@/components/ui/field-trigger";
import { IconButton } from "@/components/ui/icon-button";
import { OptionBox } from "@/components/ui/option-row";
import { attachedTrigger } from "@/components/ui/surface";
import { useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { cn } from "@/lib/utils";

interface MultiSelectOption {
  value: string;
  label: string;
  description?: string;
}

/** A `plain` list with fewer options than this is read at a glance. */
const SEARCH_FROM = 7;

export function MultiSelect({
  options,
  searchQuery,
  onSearchChange,
  onCreateOption,
  creating = false,
  value,
  onChange,
  onBlur,
  onOpenChange,
  placeholder,
  searchPlaceholder,
  emptyText,
  disabled,
  className,
  id,
  name,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  "aria-required": ariaRequired,
  maxVisibleBadges,
  plain = false,
}: {
  options: MultiSelectOption[];
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  onCreateOption?: (name: string) => void;
  creating?: boolean;
  value: string[];
  onChange: (value: string[]) => void;
  onBlur?: () => void;
  /** For callers that save on close. */
  onOpenChange?: (open: boolean) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
  name?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: React.AriaAttributes["aria-invalid"];
  "aria-required"?: React.AriaAttributes["aria-required"];
  /** The trigger still announces the full count. */
  maxVisibleBadges?: number;
  /** Reads as wrapping text without a frame and joins its list; `className` styles the trigger. */
  plain?: boolean;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const selected = new Set(value);
  const toggle = (v: string) =>
    onChange(selected.has(v) ? value.filter((x) => x !== v) : [...value, v]);
  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? v;
  const visibleValues = maxVisibleBadges ? value.slice(0, maxVisibleBadges) : value;
  const hiddenValueCount = value.length - visibleValues.length;

  return (
    <ComboboxShell
      attached={plain}
      searchable={!plain || options.length > SEARCH_FROM}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        onOpenChange?.(next);
      }}
      onBlur={onBlur}
      label={null}
      placeholder={placeholder ?? t("selectPlaceholder")}
      searchPlaceholder={searchPlaceholder ?? t("genericSearchPlaceholder")}
      query={searchQuery}
      onQueryChange={onSearchChange}
      clientFilter
      empty={emptyText ?? t("noResultsLabel")}
      disabled={disabled}
      id={id}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      aria-invalid={ariaInvalid}
      aria-required={ariaRequired}
      renderTrigger={({ ref, ...triggerProps }) =>
        plain ? (
          <ComboboxTrigger asChild>
            <PlainButton
              {...triggerProps}
              ref={ref}
              name={name}
              type="button"
              className={cn(
                "flex items-center justify-between gap-2",
                focusRing,
                attachedTrigger,
                value.length === 0 && "text-muted-foreground",
                className,
              )}
            >
              <span className="min-w-0 flex-1 wrap-anywhere">
                {value.map(labelOf).join(", ") || placeholder || t("selectPlaceholder")}
              </span>
              <CaretDownIcon aria-hidden="true" className={selectChevron} />
            </PlainButton>
          </ComboboxTrigger>
        ) : (
          // Anchored on the whole control: badges sit above the trigger and keep their own buttons.
          <ComboboxAnchor asChild>
            <div
              ref={ref}
              className={cn(
                "relative flex min-h-control w-full min-w-0 items-center",
                value.length > 0 && "py-1 pr-9 pl-2",
                className,
              )}
            >
              {value.length > 0 && (
                <span
                  className={cn(
                    "pointer-events-none relative z-raised flex min-w-0 flex-1 flex-nowrap gap-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
                    disabled && "opacity-50",
                  )}
                >
                  {visibleValues.map((v) => (
                    <span
                      key={v}
                      data-slot="multi-select-value"
                      // The pill takes the pointer so the row scrolls under it.
                      className="pointer-events-auto bg-muted text-foreground inline-flex shrink-0 items-center gap-1 rounded-full py-0.5 pr-0.5 pl-2.5 type-label whitespace-nowrap"
                    >
                      {labelOf(v)}
                      <IconButton
                        disabled={disabled}
                        label={t("removeItemLabel", { name: labelOf(v) })}
                        size="icon-xs"
                        variant="ghost"
                        onClick={() => toggle(v)}
                        className="text-muted-foreground hover:text-foreground pointer-events-auto rounded-full"
                      >
                        <XIcon aria-hidden="true" className="size-3" />
                      </IconButton>
                    </span>
                  ))}
                  {hiddenValueCount > 0 && (
                    <CountChip className="shrink-0">+{hiddenValueCount}</CountChip>
                  )}
                </span>
              )}
              <ComboboxTrigger asChild>
                <FieldTrigger {...triggerProps} name={name} className="absolute inset-0 h-full">
                  <span
                    className={cn("truncate text-muted-foreground", value.length > 0 && "sr-only")}
                  >
                    {value.length > 0
                      ? t("selectedCount", { count: value.length })
                      : (placeholder ?? t("selectPlaceholder"))}
                  </span>
                  <CaretDownIcon aria-hidden="true" className={cn(selectChevron, "ml-auto")} />
                </FieldTrigger>
              </ComboboxTrigger>
            </div>
          </ComboboxAnchor>
        )
      }
    >
      {onCreateOption &&
        searchQuery?.trim() &&
        !options.some(
          (option) => normalizeSearchText(option.label) === normalizeSearchText(searchQuery),
        ) && (
          <CommandGroup>
            <CommandItem
              disabled={creating}
              value={searchQuery}
              onSelect={() => onCreateOption(searchQuery.trim())}
            >
              {t("addLibraryValue", { name: searchQuery.trim() })}
            </CommandItem>
          </CommandGroup>
        )}
      <CommandGroup>
        {options.map((opt) => (
          <CommandItem key={opt.value} value={opt.label} onSelect={() => toggle(opt.value)}>
            <OptionBox checked={selected.has(opt.value)} />
            <div className="flex flex-col">
              <span>{opt.label}</span>
              {opt.description && <span className="type-meta">{opt.description}</span>}
            </div>
          </CommandItem>
        ))}
      </CommandGroup>
    </ComboboxShell>
  );
}
