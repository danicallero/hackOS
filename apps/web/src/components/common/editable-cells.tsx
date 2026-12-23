"use client";

import { useId, useRef, useState } from "react";
import {
  commitAndNavigateEditableTableCell,
  editableTableCellFocus,
  editableTableEditingNavigationDirection,
  editableTablePopupProps,
  handleEditableTableGridKeyDown,
} from "@/components/common/editable-table-grid";
import { PlainButton } from "@/components/common/plain-button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useFocusWhenSettled } from "@/hooks/use-focus-when-settled";
import { useInlineEditState } from "@/hooks/use-inline-edit-state";
import { useRefocusAfterSave } from "@/hooks/use-refocus-after-save";
import { useSavedToast } from "@/hooks/use-saved-toast";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

// H59, H72: `grid` is the data-attribute prefix that keeps one table's keyboard navigation to
// itself.

interface CellProps {
  grid: string;
  fieldLabel: string;
  errorMessage: string;
  errorTitle: string;
}

/**
 * `false` is a failure the caller has already reported, `error` a reason to show at the field, and
 * `undo` what puts back exactly what was there when saving the old text again would not.
 */
export type CellSaveResult =
  | boolean
  | undefined
  | { error: string }
  | { undo: () => Promise<unknown> };

const trimmed = (draft: string) => draft.trim();

interface InlineCellOptions extends CellProps {
  value: string;
  /** A blank value is explained at the field and never reaches `onSave`. */
  required?: boolean;
  /** The text to save, or null when the draft is not valid. Trims by default. */
  parse?: (draft: string) => string | null;
  /** Shown at the field when `parse` returns null. */
  invalidMessage?: string;
  onSave: (next: string) => Promise<CellSaveResult>;
}

/** The draft, save, error, undo and focus rules of every cell with a typed value. */
export function useInlineCell({
  grid,
  fieldLabel,
  errorMessage,
  errorTitle,
  value,
  required = false,
  parse = trimmed,
  invalidMessage = errorMessage,
  onSave,
}: InlineCellOptions) {
  const { t } = useLocale();
  const { editing, setEditing, draft, setDraft, saving, setSaving, setFailed, inputRef } =
    useInlineEditState(value);
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();
  const focusWhenSettled = useFocusWhenSettled(saving);
  const savedToast = useSavedToast({ single: true });
  // Undo runs after the row has changed, so it must not save through the first render's closure.
  const latestSave = useRef(onSave);
  latestSave.current = onSave;

  function change(next: string) {
    setDraft(next);
    setError(null);
  }

  function close() {
    setDraft(value);
    setError(null);
    setEditing(false);
  }

  async function commit(typed: string, readable = true): Promise<boolean> {
    if (saving) return false;
    if (readable && typed === value) {
      close();
      return true;
    }
    if (readable && required && !typed.trim()) {
      setError(t("fieldRequired"));
      return false;
    }
    const next = readable ? parse(typed) : null;
    if (next === null) {
      setError(invalidMessage);
      return false;
    }
    if (next === value) {
      close();
      return true;
    }
    setDraft(next);
    setError(null);
    setSaving(true);
    let saved = false;
    try {
      const result = await onSave(next);
      if (result === false) return false;
      const outcome: { error?: string; undo?: () => Promise<unknown> } =
        typeof result === "object" ? result : {};
      if (outcome.error) {
        setError(outcome.error);
        return false;
      }
      saved = true;
      setEditing(false);
      const hadValue = !required || Boolean(value);
      const restore = outcome.undo ?? (async () => latestSave.current(value));
      savedToast(fieldLabel, hadValue ? restore : undefined);
      return true;
    } catch (err) {
      toast.error(apiErrorText(err, t, errorMessage), errorTitle);
      return false;
    } finally {
      setSaving(false);
      setFailed(!saved);
    }
  }

  /** The cell's address is read before the editor goes. */
  function handleKeyDown(
    event: React.KeyboardEvent<HTMLElement>,
    save: () => Promise<boolean>,
    { navigates = true, commits = true }: { navigates?: boolean; commits?: boolean } = {},
  ) {
    const returnFocus = editableTableCellFocus(event.currentTarget, grid);
    if (navigates && editableTableEditingNavigationDirection(event)) {
      void commitAndNavigateEditableTableCell(event, grid, async () => {
        const saved = await save();
        if (!saved) focusWhenSettled(returnFocus);
        return saved;
      });
    } else if (commits && event.key === "Enter") {
      event.preventDefault();
      void save().then(() => focusWhenSettled(returnFocus));
    } else if (event.key === "Escape" && !saving) {
      close();
      focusWhenSettled(returnFocus);
    }
  }

  return {
    editing,
    open: () => setEditing(true),
    draft,
    change,
    saving,
    error,
    errorId,
    inputRef,
    commit,
    handleKeyDown,
    fieldProps: {
      "aria-label": fieldLabel,
      "aria-required": required || undefined,
      "aria-invalid": error ? (true as const) : undefined,
      "aria-describedby": error ? errorId : undefined,
      disabled: saving,
    },
  };
}

/** 24px tall with a mouse and the touch target with a finger, open or closed. */
export const CELL_TRIGGER =
  "button-interaction hover:bg-muted -mx-1 block rounded-control px-1 py-0.5 text-left pointer-coarse:min-h-control";

/** The text's own edge plus the border, so opening the editor does not move it. */
const FLOATING_EDITOR =
  "bg-popover border-border has-aria-invalid:border-destructive absolute inset-y-0 left-0 z-raised flex items-center rounded-control border shadow-floating";
export const FLOATING_FIELD = "border-0 bg-transparent px-[7px] shadow-none";

/**
 * Holds an open editor and its error. The error floats under the field, because a cell would clip
 * it or grow the row; `framed` leaves it in the flow of a panel.
 */
export function InlineCellEditor({
  error,
  errorId,
  minWidth,
  framed = false,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "className" | "style"> & {
  error: string | null;
  errorId: string;
  /** Pops over the neighbouring cells instead of clipping in a narrow column (H59). */
  minWidth?: string;
  framed?: boolean;
}) {
  return (
    <Popover open={Boolean(error) && !framed}>
      <PopoverAnchor asChild>
        <div
          {...props}
          data-inline-editor=""
          className={minWidth ? FLOATING_EDITOR : "-mx-1"}
          style={minWidth ? { width: `max(100%, ${minWidth})` } : undefined}
        >
          {children}
          {framed && error && (
            <FieldError id={errorId} className="mt-1 px-1">
              {error}
            </FieldError>
          )}
        </div>
      </PopoverAnchor>
      <PopoverContent
        role="presentation"
        align="start"
        hideWhenDetached
        className="w-auto max-w-64 px-2 py-1.5"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <FieldError id={errorId}>{error}</FieldError>
      </PopoverContent>
    </Popover>
  );
}

/** `multiline` leaves the vertical arrows and Shift+Enter to the text field. */
export function InlineTextCell({
  placeholder,
  inputPlaceholder,
  inputMode,
  minWidth = "12rem",
  multiline = false,
  framed = false,
  maxLength,
  className,
  ...cell
}: InlineCellOptions & {
  /** Shown while the value is empty; never part of the accessible name. */
  placeholder?: string;
  /** An example of the format, inside the open field. */
  inputPlaceholder?: string;
  inputMode?: React.ComponentProps<"input">["inputMode"];
  /** Of the open field, when the column is narrower. */
  minWidth?: string;
  multiline?: boolean;
  /** For a form-like panel rather than a table cell. */
  framed?: boolean;
  maxLength?: number;
  className?: string;
}) {
  const { t } = useLocale();
  const { grid, value, fieldLabel } = cell;
  const editor = useInlineCell(cell);
  const focusable = { [`data-${grid}-focusable`]: "true" };

  if (!editor.editing) {
    return (
      <PlainButton
        type="button"
        onClick={editor.open}
        aria-label={`${t("editScheduleFieldAria", { field: fieldLabel })}: ${value || t("notSet")}`}
        onKeyDown={(event) => handleEditableTableGridKeyDown(event, grid)}
        {...focusable}
        {...{ [`data-${grid}-activate`]: "true" }}
        title={multiline ? undefined : value || undefined}
        className={cn(
          CELL_TRIGGER,
          "min-h-6 w-[calc(100%+0.5rem)]",
          multiline ? "whitespace-pre-wrap text-pretty wrap-anywhere" : "truncate",
          className,
        )}
      >
        {value || <span className="text-muted-foreground">{placeholder}</span>}
      </PlainButton>
    );
  }

  const fieldProps = {
    ...editor.fieldProps,
    ...focusable,
    ref: editor.inputRef as React.RefObject<(HTMLInputElement & HTMLTextAreaElement) | null>,
    value: editor.draft,
    maxLength,
    placeholder: inputPlaceholder,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      editor.change(event.target.value),
    onBlur: (event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      void editor.commit(event.currentTarget.value),
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const field = event.currentTarget;
      editor.handleKeyDown(event, () => editor.commit(field.value), {
        navigates: !multiline || event.key === "Tab",
        commits: !(multiline && event.shiftKey),
      });
    },
  };

  if (multiline) {
    return (
      <InlineCellEditor error={editor.error} errorId={editor.errorId} framed={framed}>
        <Textarea
          {...fieldProps}
          onFocus={(event) => {
            const end = event.currentTarget.value.length;
            event.currentTarget.setSelectionRange(end, end);
          }}
          className="min-h-6 resize-none px-[3px] py-px pointer-coarse:min-h-control pointer-coarse:py-[9px]"
        />
      </InlineCellEditor>
    );
  }
  return (
    <InlineCellEditor
      error={editor.error}
      errorId={editor.errorId}
      framed={framed}
      minWidth={minWidth}
    >
      <Input {...fieldProps} inputMode={inputMode} className={FLOATING_FIELD} />
    </InlineCellEditor>
  );
}

const NO_VALUE = "__none__";

export function InlineSelectCell({
  grid,
  value,
  options,
  labelForOption,
  renderValue,
  emptyLabel,
  fieldLabel,
  errorMessage,
  errorTitle,
  wrap = false,
  framed = false,
  className,
  onSave,
}: CellProps & {
  wrap?: boolean;
  /** For a form-like panel rather than a table cell. */
  framed?: boolean;
  className?: string;
  value: string | null | undefined;
  options: string[];
  labelForOption: (value: string) => string;
  renderValue?: (value: string) => React.ReactNode;
  /** The empty choice saves `null`. */
  emptyLabel?: string;
  onSave: (next: string | null) => Promise<boolean | undefined>;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const trigger = useRefocusAfterSave(saving);

  async function change(next: string) {
    setSaving(true);
    try {
      if ((await onSave(next === NO_VALUE ? null : next)) !== false) setOpen(false);
    } catch (err) {
      toast.error(apiErrorText(err, t, errorMessage), errorTitle);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Select
      bare={!framed}
      value={value ?? NO_VALUE}
      open={open}
      onOpenChange={(next) => {
        if (!saving) setOpen(next);
      }}
      onValueChange={(next) => void change(next)}
    >
      <SelectTrigger
        ref={trigger}
        size={wrap ? "content" : "default"}
        disabled={saving}
        // A combobox takes no name from its content, so the label repeats the visible value.
        aria-label={`${t("editScheduleFieldAria", { field: fieldLabel })}: ${value ? labelForOption(value) : (emptyLabel ?? t("notSet"))}`}
        {...editableTablePopupProps(grid, { open, onOpen: () => setOpen(true) })}
        className={cn(
          "w-full",
          !framed && "mx-0 px-1",
          wrap && "min-h-control py-1 text-left",
          className,
        )}
      >
        <SelectValue placeholder={emptyLabel}>
          {renderValue && value ? renderValue(value) : undefined}
        </SelectValue>
      </SelectTrigger>
      <SelectContent alignOffset={framed ? undefined : -9}>
        {emptyLabel !== undefined && <SelectItem value={NO_VALUE}>{emptyLabel}</SelectItem>}
        {options.map((option) => (
          <SelectItem key={option} value={option}>
            {labelForOption(option)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
