"use client";

import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { Popover as PopoverPrimitive } from "radix-ui";
import { useId, useState } from "react";
import { CountChip } from "@/components/common/count-chip";
import { IconButton } from "@/components/common/icon-button";
import { PlainButton } from "@/components/common/plain-button";
import { buttonVariants } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { selectChevron } from "@/components/ui/field-styles";
import { useDialogPortal } from "@/hooks/use-dialog-portal";
import { useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { cn } from "@/lib/utils";

interface MultiSelectOption {
  value: string;
  label: string;
  description?: string;
}

/**
 * One multi-select for the whole app (food intolerances, capabilities on a
 * group, filters…). Options are `{ value, label, description }`; `value` is a
 * string[] of selected values. Fully controlled and prop-driven.
 */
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
  maxVisibleBadges,
}: {
  options: MultiSelectOption[];
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  onCreateOption?: (name: string) => void;
  creating?: boolean;
  /** Selected option values. */
  value: string[];
  onChange: (value: string[]) => void;
  onBlur?: () => void;
  /** Reports the list opening and closing, for callers that save on close. */
  onOpenChange?: (open: boolean) => void;
  /** Shown in the trigger when nothing is selected. */
  placeholder?: string;
  /** Shown inside the popover's search input. */
  searchPlaceholder?: string;
  /** Shown when the search matches no options. */
  emptyText?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
  name?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: React.AriaAttributes["aria-invalid"];
  /** Keep large selections compact while the trigger still announces the full count. */
  maxVisibleBadges?: number;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const listboxId = useId();
  const { ref: boxRef, portalProps } = useDialogPortal();
  const selected = new Set(value);
  const toggle = (v: string) =>
    onChange(selected.has(v) ? value.filter((x) => x !== v) : [...value, v]);
  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? v;
  const visibleValues = maxVisibleBadges ? value.slice(0, maxVisibleBadges) : value;
  const hiddenValueCount = value.length - visibleValues.length;

  const content = (
    <PopoverPrimitive.Content
      align="start"
      sideOffset={4}
      collisionPadding={8}
      id={listboxId}
      className="pointer-events-auto bg-popover text-popover-foreground z-overlay flex max-h-(--radix-popover-content-available-height) w-(--radix-popover-trigger-width) flex-col rounded-control border shadow-floating outline-hidden"
    >
      <Command>
        <CommandInput
          value={searchQuery}
          onValueChange={onSearchChange}
          placeholder={searchPlaceholder ?? t("genericSearchPlaceholder")}
        />
        <CommandList className="max-h-64 min-h-0 flex-1">
          <CommandEmpty>{emptyText ?? t("noResultsLabel")}</CommandEmpty>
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
                <div
                  className={cn(
                    "border-primary flex size-4 items-center justify-center rounded-control border",
                    selected.has(opt.value) ? "bg-primary text-primary-foreground" : "opacity-60",
                  )}
                >
                  {selected.has(opt.value) && <CheckIcon aria-hidden="true" className="size-3" />}
                </div>
                <div className="flex flex-col">
                  <span>{opt.label}</span>
                  {opt.description && (
                    <span className="text-muted-foreground text-xs">{opt.description}</span>
                  )}
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </PopoverPrimitive.Content>
  );

  return (
    <PopoverPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        onOpenChange?.(next);
        if (!next) onBlur?.();
      }}
    >
      {/* Anchored on the whole control, not on the inner trigger button: the
          button is inset by the box's padding (and by any badges), so anchoring
          to it would leave the popover narrower than, and offset from, the
          field it belongs to. */}
      <PopoverPrimitive.Anchor asChild>
        <div
          ref={boxRef}
          className={cn(
            "relative flex min-h-control w-full min-w-0 items-center gap-2 rounded-control border border-input bg-background shadow-floating transition-[border-color,box-shadow] hover:border-ring focus-within:border-ring",
            value.length > 0 && "px-2 py-1",
            disabled && "opacity-50",
            className,
          )}
        >
          {/* Only rendered when something is selected: an empty flex-1 span would
              eat half the control and push the trigger (and its placeholder) into
              the middle of the box instead of leaving it left-aligned. */}
          {value.length > 0 && (
            <span className="pointer-events-none relative z-raised flex min-w-0 flex-wrap gap-1 pr-9">
              {visibleValues.map((v) => (
                <span
                  key={v}
                  data-slot="multi-select-value"
                  className="bg-secondary text-secondary-foreground inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap"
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
              {hiddenValueCount > 0 && <CountChip>+{hiddenValueCount}</CountChip>}
            </span>
          )}
          <PopoverPrimitive.Trigger asChild>
            <PlainButton
              id={id}
              name={name}
              type="button"
              disabled={disabled}
              onBlur={() => {
                if (!open) onBlur?.();
              }}
              role="combobox"
              onKeyDown={(event) => {
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  setOpen(true);
                }
              }}
              aria-controls={listboxId}
              aria-expanded={open}
              aria-haspopup="dialog"
              aria-label={ariaLabel}
              aria-labelledby={ariaLabelledBy}
              aria-describedby={ariaDescribedBy}
              aria-invalid={ariaInvalid}
              className={cn(
                buttonVariants({ variant: "ghost", size: "default" }),
                // The button variant never shrinks; a long placeholder must truncate, not overflow.
                "min-w-0 flex-1 shrink rounded-control px-1 text-left font-normal",
                // With badges the label is sr-only, so the chevron is the only
                // visible child: pin it to the far edge of the control instead
                // of leaving it floating where the label used to start.
                value.length > 0
                  ? "absolute inset-0 h-full w-full justify-end rounded-control px-3"
                  : // The box draws the border, so the button fills its inside and the pair stays one control tall.
                    "h-auto! self-stretch justify-between border-0 px-3 py-0",
              )}
            >
              <span className={cn(value.length > 0 && "sr-only", "truncate")}>
                {value.length > 0
                  ? t("selectedCount", { count: value.length })
                  : (placeholder ?? t("selectPlaceholder"))}
              </span>
              <CaretDownIcon aria-hidden="true" className={selectChevron} />
            </PlainButton>
          </PopoverPrimitive.Trigger>
        </div>
      </PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal {...portalProps}>{content}</PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
