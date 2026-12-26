"use client";

import { CalendarBlankIcon } from "@phosphor-icons/react/dist/csr/CalendarBlank";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Calendar, eventToday, TimeList } from "@/components/common/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import { useFieldControlProps } from "@/components/ui/field-context";
import { FieldError } from "@/components/ui/field-error";
import { fieldShell } from "@/components/ui/field-styles";
import { IconButton } from "@/components/ui/icon-button";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toDatetimeLocal } from "@/lib/datetime";
import { useEventZoneHint } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { formatDay, parseTypedDay, parseTypedTime } from "@/lib/typed-date";
import { cn } from "@/lib/utils";

type Part = "date" | "time";

/** Text still being typed, or left behind because it is no date. Null shows the stored value. */
type Drafts = Record<Part, string | null>;
const NO_DRAFTS: Drafts = { date: null, time: null };

const COMPLETE: Record<Part, RegExp> = {
  date: /^\d{4}\D\d{1,2}\D\d{2}$|\D\d{4}$/,
  time: /^\d{1,2}\D\d{2}(?:\D\d{2})?$|^\d{4}$/,
};

const TYPED =
  "h-full min-w-0 bg-transparent text-base outline-none selection:bg-primary selection:text-primary-foreground placeholder:text-muted-foreground disabled:pointer-events-none pointer-fine:text-sm";

/**
 * One box for a day, or a day and a time. Not `<input type="date">`: each browser writes it in the
 * order and clock of the system, so the same page showed 12/23/2026 in a field and 23 Dec 2026
 * beside it. Values are the event's wall clock, not the browser's (H45/H47), and a blank one is how
 * callers send `null`. `nullOption` makes "blank means X" an explicit checkbox.
 */
export function DateTimeInput({
  value,
  onChange,
  className,
  type = "datetime-local",
  nullOption,
  suggestedDate = "",
  initialDay,
  disabled,
  onClear,
  clearable = true,
  explains = true,
  id,
  min,
  max,
  step,
  onBlur,
  onKeyDown,
  ...props
}: {
  value: string;
  onChange: (value: string) => void;
  /** The box. */
  className?: string;
  type?: "date" | "datetime-local";
  nullOption?: { label: string; defaultValue?: () => string };
  /** Shown while `value` is blank; stored only once a time or day is picked. */
  suggestedDate?: string;
  /** The day the calendar opens on while nothing is chosen. */
  initialDay?: string;
  disabled?: boolean;
  onClear?: () => void;
  clearable?: boolean;
  /** False inside an editor that says itself what is wrong, reading `validity`. */
  explains?: boolean;
  min?: string;
  max?: string;
  /** Under 60, the time shows its seconds. */
  step?: number;
} & Omit<
  React.ComponentProps<"input">,
  "value" | "onChange" | "type" | "disabled" | "size" | "min" | "max" | "step"
>) {
  const { t, language } = useLocale();
  const zoneHint = useEventZoneHint(language);
  const checkboxId = useId();
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-typed-error`;
  const root = useRef<HTMLDivElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLInputElement>(null);
  const openedFrom = useRef<HTMLInputElement | null>(null);
  const [drafts, setDrafts] = useState(NO_DRAFTS);
  const [problem, setProblem] = useState<Part | null>(null);
  const [open, setOpen] = useState(false);
  const timed = type === "datetime-local";
  const seconds = step !== undefined && step < 60;
  const showsZone = timed && Boolean(zoneHint);
  const isBlank = value === "";
  const [datePart, timePart] = splitDateTimeLocal(value);
  const shownDate = datePart || suggestedDate;
  const shownTime = seconds ? timePart : timePart.slice(0, 5);
  const isDisabled = disabled || (nullOption ? isBlank : false);
  const field = useFieldControlProps({ ...props, id: inputId });
  const describedBy =
    [field["aria-describedby"], problem && explains && errorId, showsZone && `${inputId}-zone`]
      .filter(Boolean)
      .join(" ") || undefined;
  const invalid = problem ? true : field["aria-invalid"];
  // A time has bounds only on the day the range starts or ends.
  const [minDate, minTime] = splitDateTimeLocal(min ?? "");
  const [maxDate, maxTime] = splitDateTimeLocal(max ?? "");

  // A value set from outside, such as a preset, replaces what was left half typed.
  const [knownValue, setKnownValue] = useState(value);
  if (knownValue !== value) {
    setKnownValue(value);
    const focused = root.current?.contains(document.activeElement);
    if (!focused) {
      setDrafts(NO_DRAFTS);
      setProblem(null);
    }
  }

  useEffect(() => {
    if (problem) return;
    dateRef.current?.setCustomValidity("");
    timeRef.current?.setCustomValidity("");
  }, [problem]);

  // The form would send the previous value under a text that says something else.
  useEffect(() => {
    const form = root.current?.closest("form");
    if (!problem || !form) return;
    const block = (event: SubmitEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      (problem === "date" ? dateRef : timeRef).current?.focus();
    };
    form.addEventListener("submit", block, true);
    return () => form.removeEventListener("submit", block, true);
  }, [problem]);

  const explain = (part: Part) =>
    part === "date"
      ? t("dateInvalid", { example: formatDay(eventToday(), language) })
      : t("timeOfDayInvalid");

  function emit(next: string) {
    if (next !== value) onChange(next);
  }
  const withDay = (day: string) => (timed ? `${day}T${timePart || "00:00"}` : day);
  const withTime = (time: string) => `${shownDate || eventToday()}T${time}`;

  function read(part: Part, text: string): string | null {
    if (part === "date") {
      const day = parseTypedDay(text, Number((shownDate || eventToday()).slice(0, 4)));
      return day && withDay(day);
    }
    const time = parseTypedTime(text);
    return time && withTime(time);
  }

  function typeIn(part: Part, text: string) {
    setDrafts((current) => ({ ...current, [part]: text }));
    report(part, false);
    // "23/1" may be the start of 23/12, and "9" of 9:30: a short form waits for the field to be left.
    if (!COMPLETE[part].test(text.trim())) return;
    const next = read(part, text);
    if (next) emit(next);
  }

  /** False when the text cannot be read: it stays there with its reason. */
  function settle(part: Part): boolean {
    const text = drafts[part];
    if (text === null) return true;
    const blank = !text.trim();
    const next = blank ? (part === "date" || isBlank ? "" : null) : read(part, text);
    if (next === null) {
      report(part, true);
      return false;
    }
    setDrafts((current) => ({ ...current, [part]: null }));
    report(part, false);
    if (blank && part === "date" && value) onClear?.();
    emit(next);
    return true;
  }

  /** Synchronous, so a cell that commits on this same blur can tell from `validity`. */
  function report(part: Part, wrong: boolean) {
    const input = part === "date" ? dateRef.current : timeRef.current;
    input?.setCustomValidity(wrong ? explain(part) : "");
    setProblem((current) => (wrong ? part : current === part ? null : current));
  }

  function pick(next: string) {
    setDrafts(NO_DRAFTS);
    report("date", false);
    report("time", false);
    emit(next);
  }

  const typed = (part: Part, shown: string) => ({
    type: "text",
    value: drafts[part] ?? shown,
    disabled: isDisabled,
    autoComplete: "off",
    spellCheck: false,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
    "aria-required": field["aria-required"],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => typeIn(part, event.target.value),
    onFocus: (event: React.FocusEvent<HTMLInputElement>) => event.currentTarget.select(),
    // The reason is already under the field, so the browser's bubble would say it twice.
    onInvalid: (event: React.FormEvent<HTMLInputElement>) => {
      const input = event.currentTarget;
      if (!input.validity.customError) return;
      event.preventDefault();
      const firstInvalid = [...(input.form?.elements ?? [])].find(
        (control) => "validity" in control && !(control as HTMLInputElement).validity.valid,
      );
      if (firstInvalid === input) input.focus();
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.altKey && event.key === "ArrowDown") {
        event.preventDefault();
        event.stopPropagation();
        openedFrom.current = event.currentTarget;
        setOpen(true);
        return;
      }
      const explainedOutside = problem === part && !explains;
      if (event.key !== "Enter" || drafts[part] === null || explainedOutside) {
        onKeyDown?.(event);
        return;
      }
      event.stopPropagation();
      const input = event.currentTarget;
      let settled = false;
      flushSync(() => {
        settled = settle(part);
      });
      // Whoever listens above acts on the value they hold, so they hear Enter once they have this one.
      const again = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
      if ((!settled && explains) || !input.dispatchEvent(again)) event.preventDefault();
    },
  });

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only keeps the focus moving inside from reading as leaving; the controls inside are the interactive ones.
    <div
      ref={root}
      className="w-full min-w-0 space-y-2"
      onBlur={(event) => {
        // An editor around it closes on leaving, and the calendar is not leaving.
        const next = event.relatedTarget;
        if (root.current?.contains(next) || popover.current?.contains(next))
          event.stopPropagation();
      }}
    >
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
            onCheckedChange={(checked) =>
              pick(
                checked === true
                  ? ""
                  : (nullOption.defaultValue?.() ?? toDatetimeLocal(new Date().toISOString())),
              )
            }
          />
          {nullOption.label}
        </label>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <div className="flex min-w-0 items-center gap-2">
          <PopoverAnchor asChild>
            <div
              data-slot="datetime-input"
              data-disabled={isDisabled || undefined}
              data-invalid={(invalid && invalid !== "false") || undefined}
              className={cn(fieldShell, "gap-1 pr-1 pl-3", className)}
            >
              <input
                {...props}
                {...typed("date", formatDay(shownDate, language))}
                ref={dateRef}
                id={inputId}
                data-part="date"
                placeholder={t("datePlaceholder")}
                onBlur={(event) => {
                  settle("date");
                  onBlur?.(event);
                }}
                className={cn(TYPED, timed ? "w-[7.5em] shrink" : "flex-1")}
              />
              {timed && (
                <>
                  <input
                    {...typed("time", shownTime)}
                    ref={timeRef}
                    data-part="time"
                    placeholder="HH:MM"
                    onBlur={() => settle("time")}
                    aria-label={
                      props["aria-label"] && t("timeOfField", { field: props["aria-label"] })
                    }
                    aria-labelledby={
                      props["aria-label"]
                        ? undefined
                        : `${props["aria-labelledby"] ?? `${inputId}-label`} ${inputId}-time`
                    }
                    className={cn(
                      TYPED,
                      "shrink-0 tabular-nums",
                      seconds ? "w-[5em]" : "w-[3.5em]",
                    )}
                  />
                  <span id={`${inputId}-time`} hidden>
                    {t("timeLabel")}
                  </span>
                </>
              )}
              <span className="ml-auto flex shrink-0 items-center text-muted-foreground">
                {clearable && value && !disabled && (
                  <IconButton
                    variant="ghost"
                    size="icon-xs"
                    label={t("clearDate")}
                    onClick={() => {
                      pick("");
                      onClear?.();
                      // A null option disables the field it empties.
                      if (nullOption) document.getElementById(checkboxId)?.focus();
                      else dateRef.current?.focus();
                    }}
                  >
                    <XIcon aria-hidden="true" />
                  </IconButton>
                )}
                <PopoverTrigger asChild>
                  <IconButton
                    variant="ghost"
                    size="icon-xs"
                    label={t(timed ? "chooseDateAndTime" : "chooseDate")}
                    disabled={isDisabled}
                  >
                    <CalendarBlankIcon aria-hidden="true" />
                  </IconButton>
                </PopoverTrigger>
              </span>
            </div>
          </PopoverAnchor>
          {showsZone && (
            <span id={`${inputId}-zone`} className="shrink-0 type-meta">
              {zoneHint}
            </span>
          )}
        </div>
        <PopoverContent
          ref={popover}
          align="start"
          aria-label={t(timed ? "chooseDateAndTime" : "chooseDate")}
          className="flex w-auto gap-2 p-(--inset-compact)"
          // The calendar puts the focus on its own day.
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => {
            if (!openedFrom.current) return;
            event.preventDefault();
            openedFrom.current.focus();
            openedFrom.current = null;
          }}
          // Its keys are not those of the row or the form behind it.
          onKeyDown={(event) => event.stopPropagation()}
        >
          <Calendar
            value={datePart}
            initialDay={
              suggestedDate || initialDay || (minDate > eventToday() ? minDate : undefined)
            }
            min={minDate || undefined}
            max={maxDate || undefined}
            onSelect={(day) => {
              pick(withDay(day));
              if (!timed) setOpen(false);
            }}
          />
          {timed && (
            <TimeList
              value={timePart.slice(0, 5)}
              min={minDate && shownDate === minDate ? minTime : undefined}
              max={maxDate && shownDate === maxDate ? maxTime : undefined}
              onSelect={(time) => {
                pick(withTime(time));
                setOpen(false);
              }}
            />
          )}
        </PopoverContent>
      </Popover>
      {problem && explains && <FieldError id={errorId}>{explain(problem)}</FieldError>}
    </div>
  );
}

/** Seconds are kept for callers with `step` under 60s. */
function splitDateTimeLocal(value: string): [date: string, time: string] {
  if (!value) return ["", ""];
  const [date, time = ""] = value.split("T");
  return [date, time];
}
