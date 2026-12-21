"use client";

import { useState } from "react";
import {
  commitAndNavigateEditableTableCell,
  editableTableEditingNavigationDirection,
  handleEditableTableGridKeyDown,
  refocusEditableTableCell,
} from "@/components/common/editable-table-grid";
import { PlainButton } from "@/components/common/plain-button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useInlineEditState } from "@/hooks/use-inline-edit-state";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

// Inline editors shared by the spreadsheet-like tables (H59, H72). `grid` is the
// data-attribute prefix that keeps one table's keyboard navigation to itself.

interface CellProps {
  grid: string;
  fieldLabel: string;
  errorMessage: string;
  errorTitle: string;
}

/** `false` keeps the editor open. */
type SaveResult = boolean | undefined;

/**
 * Click (mouse or keyboard Enter/Space on the focused trigger) to edit; Enter or
 * blur commits, Escape reverts. `multiline` shows the whole value, and leaves
 * the vertical arrows and Shift+Enter to the text field.
 */
export function InlineTextCell({
  grid,
  value,
  placeholder,
  fieldLabel,
  errorMessage,
  errorTitle,
  multiline = false,
  maxLength,
  className,
  onSave,
}: CellProps & {
  value: string;
  placeholder?: string;
  multiline?: boolean;
  maxLength?: number;
  className?: string;
  onSave: (next: string) => Promise<SaveResult>;
}) {
  const { t } = useLocale();
  const { editing, setEditing, draft, setDraft, saving, setSaving, inputRef } =
    useInlineEditState(value);

  async function commit(nextDraft = draft): Promise<boolean> {
    if (saving) return false;
    setSaving(true);
    try {
      const saved = (await onSave(nextDraft)) !== false;
      if (saved) setEditing(false);
      return saved;
    } catch (err) {
      toast.error(apiErrorText(err, t, errorMessage), errorTitle);
      return false;
    } finally {
      setSaving(false);
    }
  }

  const focusable = { [`data-${grid}-focusable`]: "true" };

  if (!editing) {
    return (
      <PlainButton
        type="button"
        onClick={() => setEditing(true)}
        aria-label={`${t("editScheduleFieldAria", { field: fieldLabel })}: ${value || placeholder || "—"}`}
        onKeyDown={(event) => handleEditableTableGridKeyDown(event, grid)}
        {...focusable}
        {...{ [`data-${grid}-activate`]: "true" }}
        title={multiline ? undefined : value || undefined}
        className={cn(
          "button-interaction hover:bg-muted -mx-1 block w-full rounded-control px-1 py-0.5 text-left",
          multiline ? "min-h-6 whitespace-pre-wrap text-pretty wrap-anywhere" : "truncate",
          className,
        )}
      >
        {value || <span className="text-muted-foreground">{placeholder ?? "—"}</span>}
      </PlainButton>
    );
  }

  const fieldProps = {
    // The hook types its ref for inputs; a textarea takes the same ref.
    ref: inputRef as React.RefObject<(HTMLInputElement & HTMLTextAreaElement) | null>,
    "aria-label": fieldLabel,
    value: draft,
    maxLength,
    disabled: saving,
    ...focusable,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setDraft(event.target.value),
    onBlur: (event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      void commit(event.currentTarget.value),
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const field = event.currentTarget;
      const caretKey = multiline && event.key !== "Tab";
      if (!caretKey && editableTableEditingNavigationDirection(event)) {
        void commitAndNavigateEditableTableCell(event, grid, () => commit(field.value));
        return;
      }
      if (event.key === "Enter" && !(multiline && event.shiftKey)) {
        event.preventDefault();
        void commit(field.value).then(() => refocusEditableTableCell(field, grid));
      } else if (event.key === "Escape") {
        setDraft(value);
        setEditing(false);
        refocusEditableTableCell(field, grid);
      }
    },
  };

  if (multiline) {
    return (
      <Textarea
        {...fieldProps}
        onFocus={(event) => {
          const end = event.currentTarget.value.length;
          event.currentTarget.setSelectionRange(end, end);
        }}
        className="-mx-1 min-h-6 w-[calc(100%+0.5rem)] resize-none px-1 py-0.5"
      />
    );
  }
  // Pops out over neighboring cells instead of clipping when the column is
  // narrower than the content being edited (H59).
  return (
    <div
      className="bg-popover border-border absolute inset-y-0 left-0 z-sticky flex items-center rounded-control border shadow-floating"
      style={{ width: "max(100%, 12rem)" }}
    >
      <Input {...fieldProps} className="w-full border-0 bg-transparent text-sm shadow-none" />
    </div>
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
  /** Shows the whole value on as many lines as it needs. */
  wrap?: boolean;
  /** Keeps the field's own frame, for a form-like panel rather than a table cell. */
  framed?: boolean;
  className?: string;
  value: string | null | undefined;
  options: string[];
  labelForOption: (value: string) => string;
  /** Replaces the plain label in the closed cell. */
  renderValue?: (value: string) => React.ReactNode;
  /** Offers an empty choice, saved as `null`. */
  emptyLabel?: string;
  onSave: (next: string | null) => Promise<SaveResult>;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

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
      value={value ?? NO_VALUE}
      open={open}
      onOpenChange={(next) => {
        if (!saving) setOpen(next);
      }}
      onValueChange={(next) => void change(next)}
    >
      <SelectTrigger
        size={wrap ? "content" : "default"}
        disabled={saving}
        // A combobox takes no name from its content, so the label repeats the visible value.
        aria-label={`${t("editScheduleFieldAria", { field: fieldLabel })}: ${value ? labelForOption(value) : (emptyLabel ?? "—")}`}
        onKeyDown={(event) => {
          // An open menu owns its keys; the grid arrows apply to the closed trigger.
          if (open && event.key !== "Tab") return;
          handleEditableTableGridKeyDown(event, grid);
        }}
        // Not activated on arrival: an open menu swallows Tab, which would end the navigation here.
        {...{ [`data-${grid}-focusable`]: "true" }}
        className={cn(
          "w-full",
          !framed && "border-0 bg-transparent px-1 shadow-none",
          wrap && "min-h-control py-1 text-left",
          className,
        )}
      >
        <SelectValue placeholder={emptyLabel}>
          {renderValue && value ? renderValue(value) : undefined}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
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
