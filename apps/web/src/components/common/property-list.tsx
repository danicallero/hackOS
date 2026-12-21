"use client";

import { FloppyDiskIcon } from "@phosphor-icons/react/dist/csr/FloppyDisk";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { Children, createContext, type ReactNode, useContext, useId, useState } from "react";
import { IconButton } from "@/components/common/icon-button";
import { MultiSelect } from "@/components/common/multi-select";
import { PlainButton } from "@/components/common/plain-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

/** Rows kept on narrow screens before "Show all" (docs/ui-standard.md §1, T2). */
const FOLDED_ROWS = 3;
const UNDO_MS = 6_000;

/** Row height shared with `SkeletonProperties`. */
export const PROPERTY_ROW = "min-h-8 py-1.5 leading-5";

/** The editor open in this list, so opening another closes the first instead of stacking forms. */
const OpenEditor = createContext<{
  open: string | null;
  setOpen: (id: string | null) => void;
} | null>(null);

/**
 * A record's properties (docs/ui-standard.md §3 Records): label 112 px, value
 * 14 px, 32 px rows. The only place a single field is edited in place, one
 * field at a time.
 */
export function PropertyList({
  title,
  fold = true,
  stacked = false,
  className,
  children,
}: {
  /** Read by assistive tech; the panel shows no visible heading. */
  title: string;
  /** Narrow screens show the first three rows and a "Show all" control. */
  fold?: boolean;
  /** Stack labels above values when a property contains rich content. */
  stacked?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const rows = Children.toArray(children).filter(Boolean);
  const folds = fold && rows.length > FOLDED_ROWS;
  return (
    <section aria-label={title} className={cn("min-w-0", className)}>
      <OpenEditor.Provider value={{ open, setOpen }}>
        <dl
          className={cn(
            "grid gap-x-4",
            stacked ? "grid-cols-1 gap-y-3" : "grid-cols-[fit-content(160px)_minmax(0,1fr)]",
          )}
        >
          {rows.map((row, index) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: toArray already keys the rows
              key={index}
              className={cn(
                stacked ? "min-w-0" : "col-span-2 grid grid-cols-subgrid",
                folds && !expanded && index >= FOLDED_ROWS && "max-md:hidden",
              )}
            >
              {row}
            </div>
          ))}
        </dl>
      </OpenEditor.Provider>
      {folds && (
        <Button
          type="button"
          variant="link"
          className="md:hidden"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? t("showLess") : t("propertiesShowAll")}
        </Button>
      )}
    </section>
  );
}

function Label({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <dt className={cn("text-muted-foreground min-w-28 text-meta whitespace-nowrap", PROPERTY_ROW)}>
      {htmlFor ? <label htmlFor={htmlFor}>{children}</label> : children}
    </dt>
  );
}

/** A read-only pair. Leave `children` empty for a blank value, never "—". */
export function Property({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <>
      <Label>{label}</Label>
      <dd className={cn("flex min-w-0 items-start gap-2 text-sm wrap-anywhere", PROPERTY_ROW)}>
        {children}
      </dd>
    </>
  );
}

type Option = { value: string; label: string };

/**
 * Saves at once and offers Undo (docs/ui-standard.md §4): `onSave` persists
 * one value and is called again with the previous one to undo.
 */
function useImmediateSave<T>(label: string, value: T, onSave: (next: T) => Promise<unknown>) {
  const { t } = useLocale();
  const [pending, setPending] = useState(false);
  async function save(next: T) {
    if (Object.is(next, value)) return true;
    const previous = value;
    setPending(true);
    try {
      await onSave(next);
      toast.success(t("propertySaved", { field: label }), {
        compactTitle: label,
        duration: UNDO_MS,
        action: {
          label: t("undo"),
          onClick: () => {
            onSave(previous).catch((err) =>
              toast.error(apiErrorText(err, t, t("actionFailedGeneric")), label),
            );
          },
        },
      });
      return true;
    } catch (err) {
      toast.error(apiErrorText(err, t, t("actionFailedGeneric")), label);
      return false;
    } finally {
      setPending(false);
    }
  }
  return { pending, save };
}

function ValueTrigger({
  children,
  pending,
  ...props
}: React.ComponentProps<"button"> & { pending?: boolean }) {
  const { t } = useLocale();
  const empty = children === null || children === undefined || children === "";
  return (
    <PlainButton
      type="button"
      aria-busy={pending || undefined}
      className={cn(
        "button-interaction -mx-1.5 flex min-h-8 w-[calc(100%+0.75rem)] min-w-0 items-center rounded-control px-1.5 py-1.5 text-left text-sm leading-5 wrap-anywhere",
        "hover:bg-muted/60 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-2",
        empty && "text-muted-foreground",
      )}
      {...props}
    >
      {empty ? t("notSet") : children}
    </PlainButton>
  );
}

/** Stands for "not set" in the list: a Radix item cannot hold an empty value. */
const CLEAR_VALUE = "__clear__";

/** A value picked from a short fixed list; the pick saves at once. */
export function SelectProperty({
  label,
  value,
  options,
  onSave,
  disabled,
  clearable = false,
}: {
  label: string;
  value: string | null;
  options: readonly Option[];
  onSave: (next: string | null) => Promise<unknown>;
  disabled?: boolean;
  /** Adds a "Not set" choice that saves `null`. */
  clearable?: boolean;
}) {
  const { t } = useLocale();
  const group = useContext(OpenEditor);
  const { pending, save } = useImmediateSave(label, value, onSave);
  const current = options.find((option) => option.value === value)?.label ?? value ?? "";
  if (disabled) return <Property label={label}>{current}</Property>;
  return (
    <>
      <Label>{label}</Label>
      <dd className="min-w-0">
        <Select
          value={value ?? ""}
          disabled={pending}
          // Picking from a list closes any text editor open in the same list.
          onOpenChange={(next) => next && group?.setOpen(null)}
          onValueChange={(next) => void save(next === CLEAR_VALUE ? null : next)}
        >
          <SelectTrigger
            aria-label={`${label}: ${current}`}
            aria-busy={pending || undefined}
            className="button-interaction -mx-1.5 min-h-8 w-[calc(100%+0.75rem)] border-transparent bg-transparent px-1.5 py-1.5 leading-5 shadow-none hover:border-transparent hover:bg-muted/60"
          >
            <SelectValue placeholder={t("notSet")} />
          </SelectTrigger>
          <SelectContent>
            {clearable && value !== null && (
              <SelectItem value={CLEAR_VALUE} className="text-muted-foreground">
                {t("notSet")}
              </SelectItem>
            )}
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </dd>
    </>
  );
}

/** Text values are edited in their row; Enter saves a single line and Escape cancels. */
export function TextProperty({
  label,
  value,
  onSave,
  disabled,
  maxLength,
  multiline = false,
}: {
  label: string;
  value: string | null;
  onSave: (next: string | null) => Promise<unknown>;
  disabled?: boolean;
  maxLength?: number;
  multiline?: boolean;
}) {
  const { t } = useLocale();
  const id = useId();
  const group = useContext(OpenEditor);
  const [soloEditing, setSoloEditing] = useState(false);
  const editing = group ? group.open === id : soloEditing;
  const setEditing = (next: boolean) =>
    group ? group.setOpen(next ? id : group.open === id ? null : group.open) : setSoloEditing(next);
  const [draft, setDraft] = useState(value ?? "");
  const { pending, save } = useImmediateSave(label, value, onSave);
  if (disabled) return <Property label={label}>{value}</Property>;
  const control = {
    id,
    value: draft,
    maxLength,
    autoFocus: true,
    disabled: pending,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setDraft(event.target.value),
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setEditing(false);
      }
    },
  };
  return (
    <>
      <Label htmlFor={editing ? id : undefined}>{label}</Label>
      <dd className="min-w-0">
        {editing ? (
          <form
            // The editor takes the row's own height, so opening it moves nothing below.
            className={cn("flex min-w-0 gap-1", multiline ? "items-start" : "h-8 items-center")}
            onSubmit={async (event) => {
              event.preventDefault();
              if (await save(draft.trim() || null)) setEditing(false);
            }}
          >
            {multiline ? (
              <Textarea {...control} rows={3} />
            ) : (
              <Input {...control} className="h-control-xs py-0 text-sm" />
            )}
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
              onClick={() => setEditing(false)}
            >
              <XIcon aria-hidden="true" className="size-5" />
            </IconButton>
          </form>
        ) : (
          <ValueTrigger
            pending={pending}
            aria-label={`${label}: ${value ?? ""}`}
            onClick={() => {
              setDraft(value ?? "");
              setEditing(true);
            }}
          >
            {multiline && value ? <span className="whitespace-pre-wrap">{value}</span> : value}
          </ValueTrigger>
        )}
      </dd>
    </>
  );
}

/** Several values from a list: picks collect while open and save once on close. */
export function MultiSelectProperty({
  label,
  value,
  options,
  onSave,
  disabled,
}: {
  label: string;
  value: readonly string[];
  options: readonly Option[];
  onSave: (next: string[]) => Promise<unknown>;
  disabled?: boolean;
}) {
  const group = useContext(OpenEditor);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[] | null>(null);
  const key = (values: readonly string[]) =>
    [...values].sort((a, b) => a.localeCompare(b)).join(",");
  const { pending, save } = useImmediateSave(label, key(value), (next: string) =>
    onSave(next ? next.split(",") : []),
  );
  const current = options
    .filter((option) => value.includes(option.value))
    .map((option) => option.label)
    .join(", ");
  if (disabled) return <Property label={label}>{current}</Property>;
  return (
    <>
      <Label>{label}</Label>
      <dd className="min-w-0">
        <MultiSelect
          aria-label={`${label}: ${current}`}
          options={[...options]}
          value={draft ?? [...value]}
          disabled={pending}
          onOpenChange={(next) => {
            setOpen(next);
            if (next) {
              group?.setOpen(null);
              setDraft([...value]);
            }
          }}
          onChange={(next) => {
            setDraft(next);
            if (!open) void save(key(next)).then(() => setDraft(null));
          }}
          onBlur={() => {
            if (draft) void save(key(draft)).then(() => setDraft(null));
          }}
        />
      </dd>
    </>
  );
}
