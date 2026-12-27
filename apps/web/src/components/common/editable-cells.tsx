"use client";

import { type Ref, useId, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import {
  commitAndNavigateEditableTableCell,
  editableTableCellFocus,
  editableTableEditingNavigationDirection,
  editableTablePopupProps,
  handleEditableTableGridKeyDown,
} from "@/components/common/editable-table-grid";
import { VALUE_FIELD } from "@/components/common/inline-text-form";
import { PlainButton } from "@/components/common/plain-button";
import { VALUE_BLEED, VALUE_CONTROL, ValueTrigger } from "@/components/common/property-list";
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
import { attachedTrigger } from "@/components/ui/surface";
import { Textarea } from "@/components/ui/textarea";
import { HoverHint } from "@/components/ui/tooltip";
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

/** H59, H72: styles/cells.css draws every state on the box of the table cell that holds it. */
export const CELL_TRIGGER = "cell-control focus-visible:outline-none!";

/** The frame belongs to the cell, so the field inside it draws none. */
export const CELL_FIELD =
  "grow self-stretch rounded-none border-0 bg-transparent! px-2 shadow-none ring-0! disabled:text-muted-foreground disabled:opacity-100 forced-colors:focus-visible:outline-none data-[size=default]:h-auto";

const LIST_GAP = 4;

/** Lists open under the cell's frame, and in a tall row the control ends before its cell does. */
export function cellListOffset(control: HTMLElement | null): number {
  const cell = control?.closest('[data-slot="table-cell"]');
  if (!control || !cell) return LIST_GAP;
  return cell.getBoundingClientRect().bottom - control.getBoundingClientRect().bottom + LIST_GAP;
}

function useCellFrame(line: boolean) {
  const frame = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = frame.current;
    if (!node) return;
    // The frame is larger than a text of several lines: a press on it must not leave the field.
    const keepFocus = (event: MouseEvent) => {
      if (event.target === node) event.preventDefault();
    };
    node.addEventListener("mousedown", keepFocus);
    const table = node.closest('[data-slot="table-container"]');
    if (line && table) {
      node.scrollIntoView({ block: "nearest", inline: "nearest" });
      // So a field that grows with its text is never cut by the table's edge.
      const room = table.getBoundingClientRect().right - node.getBoundingClientRect().left;
      node.style.setProperty("--cell-room", `${room}px`);
    }
    return () => node.removeEventListener("mousedown", keepFocus);
  }, [line]);
  return frame;
}

/**
 * Holds an open editor and its error. The error floats under the field, because a cell would clip
 * it or grow the row; `framed` leaves it in the flow of a panel.
 */
export function InlineCellEditor({
  ref,
  error,
  errorId,
  line = false,
  minWidth,
  framed = false,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "ref" | "className" | "style"> & {
  ref?: Ref<HTMLDivElement | null>;
  error: string | null;
  errorId: string;
  /** One line of text, which grows over the next cells while it does not fit. */
  line?: boolean;
  /** For fields that cannot be narrower than this. */
  minWidth?: string;
  framed?: boolean;
}) {
  const frame = useCellFrame(line);
  useImperativeHandle<HTMLDivElement | null, HTMLDivElement | null>(ref, () => frame.current);
  return (
    <Popover open={Boolean(error) && !framed}>
      <PopoverAnchor asChild>
        <div
          {...props}
          ref={frame}
          data-inline-editor=""
          data-line={line || undefined}
          className={framed ? VALUE_BLEED : "cell-editor"}
          style={minWidth ? { minWidth: `max(100%, ${minWidth})` } : undefined}
        >
          {children}
          {framed && error && (
            <FieldError id={errorId} className="mt-1 px-1.5">
              {error}
            </FieldError>
          )}
        </div>
      </PopoverAnchor>
      <PopoverContent
        role="presentation"
        align="start"
        sideOffset={cellListOffset(frame.current)}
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
    const trigger = {
      onClick: editor.open,
      "aria-label": `${t("editScheduleFieldAria", { field: fieldLabel })}: ${value || t("notSet")}`,
      onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
        handleEditableTableGridKeyDown(event, grid);
      },
      ...focusable,
      [`data-${grid}-activate`]: "true",
    };
    if (framed)
      return (
        <ValueTrigger {...trigger}>
          {multiline && value ? (
            <span className="whitespace-pre-wrap">{value}</span>
          ) : (
            value || placeholder
          )}
        </ValueTrigger>
      );
    return (
      <HoverHint text={multiline ? undefined : value} whenCut>
        <PlainButton
          {...trigger}
          className={cn(
            CELL_TRIGGER,
            multiline ? "whitespace-pre-wrap text-pretty wrap-anywhere" : "truncate",
            className,
          )}
        >
          {value || <span className="text-muted-foreground">{placeholder}</span>}
        </PlainButton>
      </HoverHint>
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
          className={
            framed
              ? cn(VALUE_FIELD, "resize-none")
              : cn(
                  CELL_FIELD,
                  "block min-h-6 resize-none py-0.5 pointer-coarse:min-h-control pointer-coarse:py-2.5",
                )
          }
        />
      </InlineCellEditor>
    );
  }
  return (
    <InlineCellEditor error={editor.error} errorId={editor.errorId} framed={framed} line={!framed}>
      <Input
        {...fieldProps}
        inputMode={inputMode}
        className={
          framed
            ? cn(VALUE_FIELD, "data-[size=default]:h-auto")
            : cn(CELL_FIELD, "field-sizing-content")
        }
      />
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
  required = false,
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
  /** `emptyLabel` only names a blank value: once there is one, it cannot be cleared. */
  required?: boolean;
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
      value={value ?? (required ? "" : NO_VALUE)}
      open={open}
      onOpenChange={(next) => {
        if (!saving) setOpen(next);
      }}
      onValueChange={(next) => void change(next)}
    >
      <SelectTrigger
        ref={trigger}
        size={wrap || framed ? "content" : "default"}
        disabled={saving}
        // A combobox takes no name from its content, so the label repeats the visible value.
        aria-label={`${t("editScheduleFieldAria", { field: fieldLabel })}: ${value ? labelForOption(value) : (emptyLabel ?? t("notSet"))}`}
        {...editableTablePopupProps(grid, { open, onOpen: () => setOpen(true) })}
        className={cn(
          "max-w-none border-0 bg-transparent shadow-none",
          framed
            ? cn(VALUE_CONTROL, attachedTrigger, "items-start")
            : cn(
                CELL_TRIGGER,
                "flex w-[calc(100%+1rem)] px-2 py-0.5 ring-0! disabled:cursor-progress disabled:opacity-100 data-[size=default]:h-auto",
                "data-[size=content]:min-h-0 data-[size=content]:py-0.5",
              ),
          className,
        )}
      >
        <SelectValue placeholder={emptyLabel}>
          {renderValue && value ? renderValue(value) : undefined}
        </SelectValue>
      </SelectTrigger>
      <SelectContent attached={framed} sideOffset={cellListOffset(trigger.current)}>
        {emptyLabel !== undefined && !required && (
          <SelectItem value={NO_VALUE}>{emptyLabel}</SelectItem>
        )}
        {options.map((option) => (
          <SelectItem key={option} value={option}>
            {labelForOption(option)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
