"use client";

import { FloppyDiskIcon } from "@phosphor-icons/react/dist/csr/FloppyDisk";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { type Ref, useId, useImperativeHandle, useRef, useState } from "react";
import { FieldError } from "@/components/ui/field-error";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useFocusWhenSettled } from "@/hooks/use-focus-when-settled";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** The control that opens a row editor carries this id, so focus can go back to it. */
export const inlineEditorTriggerId = (editorId: string) => `${editorId}-trigger`;

/** 5px plus the border equals the value's 6px, so opening the editor does not move the text. */
const FIELD = "min-h-8 p-[5px] leading-5 shadow-none focus-visible:ring-1";

export interface InlineTextFormHandle {
  closeIfUnchanged: () => void;
}

/** docs/ui-standard.md §3: one text value edited where it is read. */
export function InlineTextForm({
  ref,
  id,
  label,
  value,
  onSave,
  onClose,
  multiline = false,
  required = false,
  maxLength,
  placeholder,
  className,
  actionsClassName,
}: {
  ref?: Ref<InlineTextFormHandle>;
  id: string;
  /** Only when no visible label points at `id`. */
  label?: string;
  value: string | null;
  /** Reports its own failure and resolves false, which keeps the draft open. */
  onSave: (next: string | null) => Promise<boolean>;
  /** `focusWithin` is false when the person has already moved on to another control. */
  onClose: (focusWithin: boolean) => void;
  multiline?: boolean;
  /** A blank value is explained under the field and never reaches `onSave`. */
  required?: boolean;
  maxLength?: number;
  placeholder?: string;
  className?: string;
  actionsClassName?: string;
}) {
  const { t } = useLocale();
  const [draft, setDraft] = useState(value ?? "");
  const errorId = useId();
  const [blankTried, setBlankTried] = useState(false);
  const [pending, setPending] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const focusWhenSettled = useFocusWhenSettled(pending);
  const next = draft.trim() || null;
  const changed = next !== (value || null);
  const invalid = required && blankTried && !next;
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
    if (required && !next) {
      setBlankTried(true);
      return;
    }
    setPending(true);
    try {
      if (await onSave(next)) close();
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
    maxLength,
    placeholder,
    "aria-label": label,
    "aria-required": required || undefined,
    "aria-invalid": invalid || undefined,
    "aria-describedby": invalid ? errorId : undefined,
    autoFocus: true,
    disabled: pending,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setDraft(event.target.value),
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
      className={cn("relative flex items-start gap-1", className)}
      onSubmit={(event) => void submit(event)}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || pending) return;
        event.preventDefault();
        close();
      }}
    >
      <div className="min-w-0 flex-1 space-y-1">
        {multiline ? (
          <Textarea {...control} rows={1} className={cn(FIELD, "resize-none")} />
        ) : (
          <Input
            {...control}
            autoComplete="off"
            className={cn(FIELD, "data-[size=default]:h-auto")}
          />
        )}
        {invalid && <FieldError id={errorId}>{t("fieldRequired")}</FieldError>}
      </div>
      <div className={cn("flex h-8 shrink-0 items-center gap-1", actionsClassName)}>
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
