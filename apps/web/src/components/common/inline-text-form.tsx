"use client";

import { FloppyDiskIcon } from "@phosphor-icons/react/dist/csr/FloppyDisk";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { type Ref, useId, useImperativeHandle, useRef, useState } from "react";
import { CharacterCount, overLimit } from "@/components/common/character-count";
import { DateTimeInput } from "@/components/common/datetime-input";
import { FieldError } from "@/components/ui/field-error";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useFocusWhenSettled } from "@/hooks/use-focus-when-settled";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** The control that opens a row editor carries this id, so focus can go back to it. */
export const inlineEditorTriggerId = (editorId: string) => `${editorId}-trigger`;

/**
 * 5px plus the border equals the value's 6px, so opening the editor does not move the text.
 * The line height is important because the touch font rule in globals.css is unlayered.
 */
export const VALUE_FIELD =
  "min-h-8 p-[5px] leading-5! shadow-none focus-visible:ring-1 pointer-coarse:min-h-control pointer-coarse:py-[11px]";

/** What a field of its own needs to stand in for the input. */
export interface InlineField {
  id: string;
  value: string;
  onChange: (next: string) => void;
  disabled: boolean;
  required: boolean;
  errorId?: string;
}

export interface InlineTextFormHandle {
  closeIfUnchanged: () => void;
}

/** docs/design/ui-standard.md §3: one text, number or date edited where it is read. */
export function InlineTextForm({
  ref,
  id,
  label,
  value,
  onSave,
  onClose,
  multiline = false,
  required = false,
  date = false,
  numeric = false,
  validate,
  maxLength,
  placeholder,
  closesOnLeave = false,
  renderField,
  className,
  actionsClassName,
}: {
  ref?: Ref<InlineTextFormHandle>;
  id: string;
  /** Only when no visible label points at `id`. */
  label?: string;
  value: string | null;
  /** A throw is shown under the field. `false` means the caller reported it. Both keep the draft. */
  onSave: (next: string | null) => Promise<unknown>;
  /** `focusWithin` is false when the person has already moved on to another control. */
  onClose: (focusWithin: boolean) => void;
  multiline?: boolean;
  /** A blank value is explained under the field and never reaches `onSave`. */
  required?: boolean;
  /** `value` is the event's wall clock, as `DateTimeInput` takes it; `day` has no time. */
  date?: boolean | "day";
  /** Asks a phone for its number keys; the value stays text. */
  numeric?: boolean;
  /** Why a filled value cannot be saved, shown under the field. Null when it can. */
  validate?: (next: string) => string | null;
  maxLength?: number;
  placeholder?: string;
  /** Closes on leaving with nothing changed; a changed draft always stays open. */
  closesOnLeave?: boolean;
  /** For a value that needs more than one input, over the whole width. */
  renderField?: (field: InlineField) => React.ReactNode;
  className?: string;
  actionsClassName?: string;
}) {
  const { t } = useLocale();
  const [draft, setDraft] = useState(value ?? "");
  const errorId = useId();
  const [tried, setTried] = useState(false);
  const [pending, setPending] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const focusWhenSettled = useFocusWhenSettled(pending);
  const next = draft.trim() || null;
  const changed = next !== (value || null);
  // One line is cut at its limit, a pasted text of several lines would lose its end in silence.
  const counted = multiline && maxLength !== undefined;
  const over = counted && overLimit(draft, maxLength);
  const problem = next ? (validate?.(next) ?? null) : required ? t("fieldRequired") : null;
  const error = (tried ? problem : null) ?? saveError;
  const invalid = Boolean(error) || over;
  const countId = `${errorId}-count`;
  useUnsavedChangesGuard(changed);

  function hasFocus() {
    const focused = document.activeElement;
    return focused === document.body || Boolean(form.current?.contains(focused));
  }

  function close() {
    const focusWithin = hasFocus();
    if (focusWithin) {
      focusWhenSettled(() => document.getElementById(inlineEditorTriggerId(id))?.focus());
    }
    onClose(focusWithin);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (problem || over) {
      setTried(true);
      document.getElementById(id)?.focus();
      return;
    }
    setSaveError(null);
    setPending(true);
    let saved = false;
    try {
      saved = (await onSave(next)) !== false;
    } catch (err) {
      setSaveError(apiErrorText(err, t, t("actionFailedGeneric")));
    }
    try {
      if (saved) close();
      else if (hasFocus()) focusWhenSettled(() => document.getElementById(id)?.focus());
    } finally {
      setPending(false);
    }
  }

  useImperativeHandle(ref, () => ({
    closeIfUnchanged: () => {
      if (!changed && !pending) onClose(false);
    },
  }));

  const control = {
    id,
    value: draft,
    "aria-label": label,
    "aria-required": required || undefined,
    "aria-invalid": invalid || undefined,
    "aria-describedby":
      [error && errorId, counted && countId].filter(Boolean).join(" ") || undefined,
    autoFocus: true,
    disabled: pending,
  };
  const write = (text: string) => {
    setDraft(text);
    setSaveError(null);
  };
  const typed = {
    maxLength: counted ? undefined : maxLength,
    placeholder,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      write(event.target.value),
    onFocus: (event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const end = event.currentTarget.value.length;
      event.currentTarget.setSelectionRange(end, end);
    },
  };

  return (
    <form
      noValidate
      ref={form}
      data-inline-editor=""
      className={cn(
        "relative flex items-start gap-1",
        (date || renderField) && "flex-wrap justify-end",
        className,
      )}
      onSubmit={(event) => {
        // React also sends here what a menu or a dialog opened from the field submits.
        if (event.target === event.currentTarget) void submit(event);
      }}
      onBlur={(event) => {
        if (!closesOnLeave || changed || pending) return;
        if (!event.currentTarget.contains(event.relatedTarget)) onClose(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || pending) return;
        if (!event.currentTarget.contains(event.target as Node)) return;
        event.preventDefault();
        close();
      }}
    >
      <div
        className={cn("min-w-0 flex-1 space-y-1", date && "basis-60", renderField && "basis-full")}
      >
        {renderField ? (
          renderField({
            id,
            value: draft,
            onChange: write,
            disabled: pending,
            required,
            errorId: error ? errorId : undefined,
          })
        ) : date ? (
          <DateTimeInput
            type={date === "day" ? "date" : "datetime-local"}
            {...control}
            onChange={setDraft}
            className="h-8 pr-0.5 pl-[5px] shadow-none has-[input:focus-visible]:ring-1 pointer-coarse:h-control"
          />
        ) : multiline ? (
          <Textarea {...control} {...typed} rows={1} className={cn(VALUE_FIELD, "resize-none")} />
        ) : (
          <Input
            {...control}
            {...typed}
            inputMode={numeric ? "numeric" : undefined}
            autoComplete="off"
            className={cn(VALUE_FIELD, "data-[size=default]:h-auto")}
          />
        )}
        {counted && <CharacterCount id={countId} value={draft} max={maxLength} />}
        {error && <FieldError id={errorId}>{error}</FieldError>}
      </div>
      <div
        className={cn(
          "flex h-8 shrink-0 items-center gap-1 pointer-coarse:h-control",
          actionsClassName,
        )}
      >
        <IconButton
          type="submit"
          size="icon-xs"
          className="size-control-xs"
          variant="ghost"
          label={t("saveChanges")}
          loading={pending}
        >
          <FloppyDiskIcon aria-hidden="true" className="size-5" />
        </IconButton>
        <IconButton
          size="icon-xs"
          className="size-control-xs"
          variant="ghost"
          label={t("cancelEditing")}
          disabled={pending}
          onClick={close}
        >
          <XIcon aria-hidden="true" className="size-5" />
        </IconButton>
      </div>
    </form>
  );
}
