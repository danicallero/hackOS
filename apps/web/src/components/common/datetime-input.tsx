"use client";

import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useId, useRef } from "react";
import { IconButton } from "@/components/common/icon-button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { toDatetimeLocal } from "@/lib/datetime";
import { useEventZoneHint } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * #490: Safari does not enter segment typing on Tab focus, leaving the field unusable by keyboard,
 * and there is no feature detection for it.
 */
function isSafari(): boolean {
  if (typeof navigator === "undefined") return false;
  return /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);
}

/**
 * Safari's native picker is keyboard-operable, unlike the raw field. Pointer focus is skipped so a
 * click into a segment opens no popover. Call once per input: each call owns its pointer flag.
 */
function useOpenPickerOnKeyboardFocus(): Pick<
  React.ComponentProps<typeof Input>,
  "onPointerDown" | "onFocus"
> {
  const focusedViaPointer = useRef(false);
  return {
    onPointerDown: () => {
      focusedViaPointer.current = true;
    },
    onFocus: (e) => {
      const viaPointer = focusedViaPointer.current;
      focusedViaPointer.current = false;
      if (!viaPointer && isSafari()) {
        try {
          e.currentTarget.showPicker?.();
        } catch {
          // showPicker throws without transient user activation (programmatic focus).
        }
      }
    },
  };
}

/**
 * Native inputs cannot reliably be cleared (Safari has no way) and a blank value is how callers
 * send `null`. The `sm` min-width stops native text clipping; on phones it is dropped because iOS
 * Safari would push the dialog into horizontal scroll (H59). Values are the event's wall clock, not
 * the browser's (H45/H47). `nullOption` makes "blank means X" an explicit checkbox.
 */
export function DateTimeInput({
  value,
  onChange,
  className,
  type = "datetime-local",
  nullOption,
  suggestedDate = "",
  disabled,
  onClear,
  clearable = true,
  id,
  min,
  max,
  step,
  size = "default",
  ...props
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  type?: "date" | "datetime-local";
  nullOption?: { label: string; defaultValue?: () => string };
  /** Shown while `value` is blank; stored only once a time or day is picked. */
  suggestedDate?: string;
  disabled?: boolean;
  onClear?: () => void;
  clearable?: boolean;
} & Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "type" | "disabled">) {
  const { t, language } = useLocale();
  const zoneHint = useEventZoneHint(language);
  const checkboxId = useId();
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const isBlank = value === "";
  const [datePart, timePart] = splitDateTimeLocal(value);
  const shownDate = datePart || suggestedDate;
  const isDisabled = disabled || (nullOption ? isBlank : false);
  const dateFocusHandlers = useOpenPickerOnKeyboardFocus();
  const timeFocusHandlers = useOpenPickerOnKeyboardFocus();

  // A lone date or time input cannot express a combined timestamp boundary: the date picker takes
  // the boundary dates, the time picker only on a boundary date.
  const [minDate, minTime] = splitDateTimeLocal(typeof min === "string" ? min : "");
  const [maxDate, maxTime] = splitDateTimeLocal(typeof max === "string" ? max : "");
  const timeMin = minDate && shownDate === minDate ? minTime : undefined;
  const timeMax = maxDate && shownDate === maxDate ? maxTime : undefined;

  function handleDateChange(nextDate: string) {
    if (type === "date") onChange(nextDate);
    else onChange(nextDate ? `${nextDate}T${timePart || "00:00"}` : "");
  }

  function handleTimeChange(nextTime: string) {
    if (!nextTime) {
      onChange("");
      return;
    }
    onChange(`${shownDate || toDatetimeLocal(new Date().toISOString()).slice(0, 10)}T${nextTime}`);
  }

  return (
    <div className="w-full min-w-0 space-y-2">
      {nullOption && (
        <label
          htmlFor={checkboxId}
          className={cn(
            "text-muted-foreground flex items-center gap-2 text-sm",
            disabled && "opacity-50",
          )}
        >
          <Checkbox
            id={checkboxId}
            checked={isBlank}
            disabled={disabled}
            onCheckedChange={(checked) => {
              if (checked === true) onChange("");
              else
                onChange(nullOption.defaultValue?.() ?? toDatetimeLocal(new Date().toISOString()));
            }}
          />
          {nullOption.label}
        </label>
      )}
      <div className="flex min-w-0 items-center gap-2">
        <div className="relative flex min-w-0 flex-1 gap-2">
          <Input
            size={size}
            id={inputId}
            type="date"
            value={shownDate}
            onChange={(e) => handleDateChange(e.target.value)}
            onBlur={(e) => {
              // Typing a segment then Tab can leave a complete value that never fired onChange.
              if (e.target.value !== shownDate) handleDateChange(e.target.value);
            }}
            disabled={isDisabled}
            min={minDate || undefined}
            max={maxDate || undefined}
            {...dateFocusHandlers}
            className={cn(
              "min-w-0 max-w-full sm:min-w-38",
              type === "date" && clearable && value && "pr-9",
              className,
            )}
            {...props}
          />
          {/* Two controls because the browser's combined date+time popup can reset the time to
              midnight when a date is picked. */}
          {type === "datetime-local" && (
            <Input
              size={size}
              type="time"
              value={timePart}
              onChange={(e) => handleTimeChange(e.target.value)}
              onBlur={(e) => {
                if (e.target.value !== timePart) handleTimeChange(e.target.value);
              }}
              disabled={isDisabled}
              min={timeMin}
              max={timeMax}
              step={step}
              {...timeFocusHandlers}
              aria-label={t("timeLabel")}
              aria-describedby={props["aria-describedby"]}
              aria-invalid={props["aria-invalid"]}
              aria-required={props["aria-required"]}
              className={cn("min-w-0 max-w-full sm:min-w-26", value && "pr-9", className)}
            />
          )}
          {clearable && value && !disabled && (
            <IconButton
              type="button"
              variant="ghost"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onChange("");
                onClear?.();
              }}
              className="text-muted-foreground absolute top-1/2 right-1 -translate-y-1/2"
              label={t("clearDate")}
            >
              <XIcon aria-hidden="true" className="size-4" />
            </IconButton>
          )}
        </div>
        {type === "datetime-local" && zoneHint && (
          <span className="text-muted-foreground shrink-0 text-xs">{zoneHint}</span>
        )}
      </div>
    </div>
  );
}

/** Seconds are kept for callers with `step` under 60s. */
function splitDateTimeLocal(value: string): [date: string, time: string] {
  if (!value) return ["", ""];
  const [date, time = ""] = value.split("T");
  return [date, time];
}
