"use client";

import { FloppyDiskIcon } from "@phosphor-icons/react/dist/csr/FloppyDisk";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useRef, useState } from "react";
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

/** docs/ui-standard.md §3: one text value edited where it is read. */
export function InlineTextForm({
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
  id: string;
  /** Only when no visible label points at `id`. */
  label?: string;
  value: string | null;
  /** Reports its own failure and resolves false, which keeps the draft open. */
  onSave: (next: string | null) => Promise<boolean>;
  /** `focusWithin` is false when the person has already moved on to another control. */
  onClose: (focusWithin: boolean) => void;
  multiline?: boolean;
  /** Refuses a blank value and keeps the editor open. */
  required?: boolean;
  maxLength?: number;
  placeholder?: string;
  className?: string;
  actionsClassName?: string;
}) {
  const { t } = useLocale();
  const [draft, setDraft] = useState(value ?? "");
  const [pending, setPending] = useState(false);
  const [missing, setMissing] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const focusWhenSettled = useFocusWhenSettled(pending);
  useUnsavedChangesGuard(draft.trim() !== (value ?? ""));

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
    if (required && !draft.trim()) {
      setMissing(true);
      document.getElementById(id)?.focus();
      return;
    }
    setPending(true);
    try {
      if (await onSave(draft.trim() || null)) close();
      else if (hasFocus()) focusWhenSettled(() => document.getElementById(id)?.focus());
    } finally {
      setPending(false);
    }
  }

  const control = {
    id,
    value: draft,
    maxLength,
    placeholder,
    "aria-label": label,
    autoFocus: true,
    "aria-required": required || undefined,
    "aria-invalid": missing || undefined,
    "aria-describedby": missing ? `${id}-error` : undefined,
    disabled: pending,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setDraft(event.target.value);
      setMissing(false);
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    },
    onFocus: (event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const end = event.currentTarget.value.length;
      event.currentTarget.setSelectionRange(end, end);
    },
  };

  return (
    <form
      ref={form}
      className={cn("relative flex items-start gap-1", className)}
      onSubmit={(event) => void submit(event)}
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
        {missing && (
          <FieldError id={`${id}-error`} className="px-1.5 pb-0">
            {t("fieldRequired")}
          </FieldError>
        )}
      </div>
      <div className={cn("flex h-8 shrink-0 items-center gap-1", actionsClassName)}>
        <IconButton
          type="submit"
          size="icon-xs"
          className="size-control-xs"
          variant="ghost"
          label={t("save")}
          loading={pending}
        >
          <FloppyDiskIcon aria-hidden="true" className="size-5" />
        </IconButton>
        <IconButton
          size="icon-xs"
          className="size-control-xs"
          variant="ghost"
          label={t("cancel")}
          disabled={pending}
          onClick={close}
        >
          <XIcon aria-hidden="true" className="size-5" />
        </IconButton>
      </div>
    </form>
  );
}
