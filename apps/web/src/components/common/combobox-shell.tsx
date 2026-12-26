"use client";

import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { Popover as PopoverPrimitive } from "radix-ui";
import { createContext, useContext, useId, useMemo } from "react";
import { AlertAction } from "@/components/ui/alert";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { selectChevron } from "@/components/ui/field-styles";
import { FieldTrigger } from "@/components/ui/field-trigger";
import { attachedList, floatingLayer, WINDOW_MARGIN } from "@/components/ui/surface";
import { useDialogPortal } from "@/hooks/use-dialog-portal";
import { canRetry } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const ComboboxAnchor = PopoverPrimitive.Anchor;
export const ComboboxTrigger = PopoverPrimitive.Trigger;

interface ComboboxTriggerProps {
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

const ShellContext = createContext<{ inOverlay: boolean; current: string | null }>({
  inOverlay: false,
  current: null,
});

export function ComboboxItem({
  value,
  children,
  className,
  onPointerDown,
  ...props
}: React.ComponentProps<typeof CommandItem> & { value: string }) {
  const { inOverlay, current } = useContext(ShellContext);
  return (
    <CommandItem
      {...props}
      value={value}
      className={cn("pr-8", className)}
      // Inside a modal, a pointer selection must not move focus out of the combobox: Safari reads
      // that as an outside interaction and dismisses the list before cmdk emits the selection.
      onPointerDown={(event) => {
        onPointerDown?.(event);
        if (inOverlay) event.preventDefault();
      }}
    >
      {children}
      {value === current && <CheckIcon aria-hidden="true" className="absolute right-2 size-4" />}
    </CommandItem>
  );
}

export interface ComboboxShellProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Also fires when the trigger loses focus while closed. */
  onBlur?: () => void;
  label: React.ReactNode | null;
  /** `value` of the chosen `ComboboxItem`: it gets the check and the list opens on it. */
  current: string | null;
  placeholder: string;
  adornment?: React.ReactNode;
  query?: string;
  onQueryChange?: (query: string) => void;
  searchPlaceholder: string;
  /** Off when the caller already filters or searches a server. */
  clientFilter?: boolean;
  loading?: boolean;
  loadingText?: string;
  error?: React.ReactNode;
  /** The caught error, which decides whether Retry shows (R038). */
  errorCause?: unknown;
  onRetry?: () => void;
  empty?: React.ReactNode;
  /** A custom trigger must spread the props it receives. */
  renderTrigger?: (props: ComboboxTriggerProps) => React.ReactNode;
  /** Joins the list to a frameless trigger; the trigger adds `attachedTrigger`. */
  attached?: boolean;
  /** Off keeps the arrow keys but shows no search field. */
  searchable?: boolean;
  className?: string;
  id?: string;
  disabled?: boolean;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: React.AriaAttributes["aria-invalid"];
  "aria-required"?: React.AriaAttributes["aria-required"];
  /** `CommandGroup`s of `ComboboxItem`s. */
  children: React.ReactNode;
}

/** docs/design-web.md § Lists that open */
export function ComboboxShell({
  open,
  onOpenChange,
  onBlur,
  label,
  current,
  placeholder,
  adornment,
  query,
  onQueryChange,
  searchPlaceholder,
  clientFilter = false,
  loading = false,
  loadingText,
  error,
  errorCause,
  onRetry,
  empty,
  renderTrigger,
  attached = false,
  searchable = true,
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
  const inOverlay = Boolean(portalProps.container);
  const shell = useMemo(() => ({ inOverlay, current }), [inOverlay, current]);

  // A search left from last time would hide the current option.
  function changeOpen(next: boolean) {
    if (next && !open && query) onQueryChange?.("");
    onOpenChange(next);
  }

  const triggerProps: ComboboxTriggerProps = {
    ref: anchorRef,
    id,
    disabled,
    role: "combobox",
    onKeyDown: (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        changeOpen(true);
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

  const caret = <CaretDownIcon aria-hidden="true" className={selectChevron} />;

  return (
    <PopoverPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        changeOpen(next);
        if (!next) onBlur?.();
      }}
    >
      {renderTrigger ? (
        renderTrigger(triggerProps)
      ) : (
        <PopoverPrimitive.Trigger asChild>
          <FieldTrigger {...triggerProps} className={className}>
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
          </FieldTrigger>
        </PopoverPrimitive.Trigger>
      )}
      <PopoverPrimitive.Portal {...portalProps}>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={attached ? 0 : 4}
          collisionPadding={WINDOW_MARGIN}
          id={listboxId}
          data-slot="combobox-content"
          className={cn(
            floatingLayer,
            "flex max-h-(--radix-popover-content-available-height) w-(--radix-popover-trigger-width) flex-col",
            attached && [attachedList, "[--attached-head:var(--radix-popover-trigger-height)]"],
          )}
        >
          <ShellContext.Provider value={shell}>
            <Command
              current={current}
              shouldFilter={clientFilter}
              className={cn(
                "min-h-0 [&_[data-slot=command-input-wrapper]]:shrink-0",
                !searchable && "[&_[data-slot=command-input-wrapper]]:sr-only",
              )}
            >
              <CommandInput
                placeholder={searchPlaceholder}
                readOnly={!searchable}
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
                    className="flex flex-col items-center gap-2 px-2 py-6 text-center text-sm"
                  >
                    {error}
                    {onRetry && canRetry(errorCause) && (
                      <AlertAction onClick={onRetry}>{t("retry")}</AlertAction>
                    )}
                  </div>
                ) : empty ? (
                  <CommandEmpty>{empty}</CommandEmpty>
                ) : null}
                {children}
              </CommandList>
            </Command>
          </ShellContext.Provider>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
