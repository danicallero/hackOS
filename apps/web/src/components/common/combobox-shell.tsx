"use client";

import { CaretUpDownIcon } from "@phosphor-icons/react/dist/csr/CaretUpDown";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { Popover as PopoverPrimitive } from "radix-ui";
import { createContext, useContext, useId } from "react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useDialogPortal } from "@/hooks/use-dialog-portal";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const ComboboxAnchor = PopoverPrimitive.Anchor;
export const ComboboxTrigger = PopoverPrimitive.Trigger;

export interface ComboboxTriggerProps {
  ref: (node: HTMLElement | null) => void;
  id?: string;
  disabled?: boolean;
  role: "combobox";
  onKeyDown: (event: React.KeyboardEvent) => void;
  onBlur: () => void;
  "aria-controls": string;
  "aria-expanded": boolean;
  "aria-haspopup": "dialog";
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: React.AriaAttributes["aria-invalid"];
  "aria-required"?: React.AriaAttributes["aria-required"];
}

const OverlayContext = createContext(false);

/** Option row with the shared selected check; `selected` drives the check's visibility. */
export function ComboboxItem({
  selected,
  children,
  onPointerDown,
  ...props
}: React.ComponentProps<typeof CommandItem> & { selected: boolean }) {
  const inOverlay = useContext(OverlayContext);
  return (
    <CommandItem
      {...props}
      // Inside a modal, a pointer selection must not move focus out of the
      // combobox: Safari reads that as an outside interaction and dismisses the
      // list before cmdk emits the selection. Keyboard selection is unaffected.
      onPointerDown={(event) => {
        onPointerDown?.(event);
        if (inOverlay) event.preventDefault();
      }}
    >
      <CheckIcon
        aria-hidden="true"
        className={cn("size-4", selected ? "opacity-100" : "opacity-0")}
      />
      {children}
    </CommandItem>
  );
}

export interface ComboboxShellProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called when the list closes or the trigger loses focus while closed. */
  onBlur?: () => void;
  /** Selected option's text, or null to show `placeholder`. */
  label: React.ReactNode | null;
  placeholder: string;
  /** Shown before the caret, e.g. a zone's UTC offset. */
  adornment?: React.ReactNode;
  query?: string;
  onQueryChange?: (query: string) => void;
  searchPlaceholder: string;
  /** Let cmdk filter the rendered items; off when the caller already filters or searches a server. */
  clientFilter?: boolean;
  loading?: boolean;
  loadingText?: string;
  error?: React.ReactNode;
  onRetry?: () => void;
  /** Shown when there are no items and nothing is loading or failed. */
  empty?: React.ReactNode;
  /** A custom trigger (e.g. chips inside the field); it must spread the props it receives. */
  renderTrigger?: (props: ComboboxTriggerProps) => React.ReactNode;
  className?: string;
  id?: string;
  disabled?: boolean;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: React.AriaAttributes["aria-invalid"];
  "aria-required"?: React.AriaAttributes["aria-required"];
  /** The options: `CommandGroup`s of `ComboboxItem`s. */
  children: React.ReactNode;
}

/**
 * The popover, trigger, search box and loading/error/empty rows shared by
 * every picker. Pickers are thin data adapters over it (docs/DESIGN.md §
 * Lists that open).
 */
export function ComboboxShell({
  open,
  onOpenChange,
  onBlur,
  label,
  placeholder,
  adornment,
  query,
  onQueryChange,
  searchPlaceholder,
  clientFilter = false,
  loading = false,
  loadingText,
  error,
  onRetry,
  empty,
  renderTrigger,
  className,
  id,
  disabled,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  "aria-required": ariaRequired,
  children,
}: ComboboxShellProps) {
  const { t } = useLocale();
  const { ref: anchorRef, portalProps } = useDialogPortal();
  const listboxId = useId();

  const triggerProps: ComboboxTriggerProps = {
    ref: anchorRef,
    id,
    disabled,
    role: "combobox",
    onKeyDown: (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        onOpenChange(true);
      }
    },
    onBlur: () => {
      if (!open) onBlur?.();
    },
    "aria-controls": listboxId,
    "aria-expanded": open,
    "aria-haspopup": "dialog",
    "aria-label": ariaLabel,
    "aria-labelledby": ariaLabelledBy,
    "aria-describedby": ariaDescribedBy,
    "aria-invalid": ariaInvalid,
    "aria-required": ariaRequired,
  };

  const caret = (
    <CaretUpDownIcon aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />
  );

  return (
    <PopoverPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) onBlur?.();
      }}
    >
      {renderTrigger ? (
        renderTrigger(triggerProps)
      ) : (
        <PopoverPrimitive.Trigger asChild>
          <Button
            {...triggerProps}
            type="button"
            variant="outline"
            className={cn(
              "w-full min-w-0 max-w-full justify-between rounded-control font-normal",
              className,
            )}
          >
            <span
              className={cn("flex-1 truncate text-left", label == null && "text-muted-foreground")}
            >
              {label ?? placeholder}
            </span>
            {adornment ? (
              <span className="flex shrink-0 items-center gap-2">
                {adornment}
                {caret}
              </span>
            ) : (
              caret
            )}
          </Button>
        </PopoverPrimitive.Trigger>
      )}
      <PopoverPrimitive.Portal {...portalProps}>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={4}
          collisionPadding={8}
          id={listboxId}
          className="pointer-events-auto bg-popover text-popover-foreground z-overlay flex max-h-(--radix-popover-content-available-height) w-(--radix-popover-trigger-width) flex-col rounded-control border shadow-floating outline-hidden"
        >
          <OverlayContext.Provider value={Boolean(portalProps.container)}>
            <Command
              shouldFilter={clientFilter}
              className="min-h-0 [&_[data-slot=command-input-wrapper]]:shrink-0"
            >
              <CommandInput
                placeholder={searchPlaceholder}
                value={query}
                onValueChange={onQueryChange}
              />
              <CommandList aria-busy={loading || undefined} className="max-h-64 min-h-0 flex-1">
                {loading ? (
                  <div
                    role="status"
                    className="text-muted-foreground px-2 py-6 text-center text-sm"
                  >
                    {loadingText ?? t("searchingEllipsis")}
                  </div>
                ) : error ? (
                  <div
                    role="alert"
                    className="text-destructive flex flex-col items-center gap-2 px-2 py-6 text-center text-sm"
                  >
                    {error}
                    {onRetry && (
                      <Button type="button" variant="outline" onClick={onRetry}>
                        {t("retry")}
                      </Button>
                    )}
                  </div>
                ) : empty ? (
                  <CommandEmpty>{empty}</CommandEmpty>
                ) : null}
                {children}
              </CommandList>
            </Command>
          </OverlayContext.Provider>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
