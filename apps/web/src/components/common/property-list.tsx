"use client";

import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { FloppyDiskIcon } from "@phosphor-icons/react/dist/csr/FloppyDisk";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { Children, createContext, type ReactNode, useContext, useId, useState } from "react";
import { IconButton } from "@/components/common/icon-button";
import { PlainButton } from "@/components/common/plain-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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

/** A value picked from a short fixed list; the pick saves at once. */
export function SelectProperty({
  label,
  value,
  options,
  onSave,
  disabled,
}: {
  label: string;
  value: string | null;
  options: readonly Option[];
  onSave: (next: string | null) => Promise<unknown>;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { pending, save } = useImmediateSave(label, value, onSave);
  const current = options.find((option) => option.value === value)?.label ?? value ?? "";
  if (disabled) return <Property label={label}>{current}</Property>;
  return (
    <>
      <Label>{label}</Label>
      <dd className="min-w-0">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <ValueTrigger pending={pending} aria-label={`${label}: ${current}`}>
              {current}
            </ValueTrigger>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-56 p-1">
            <div role="listbox" aria-label={label}>
              {options.map((option) => (
                <PlainButton
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={option.value === value}
                  className="hover:bg-muted focus-visible:bg-muted flex min-h-8 w-full items-center gap-2 rounded-control px-2 text-left text-sm outline-none"
                  onClick={() => {
                    setOpen(false);
                    void save(option.value);
                  }}
                >
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  {option.value === value && <CheckIcon aria-hidden="true" className="size-4" />}
                </PlainButton>
              ))}
            </div>
          </PopoverContent>
        </Popover>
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
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>([...value]);
  const key = [...value].sort((a, b) => a.localeCompare(b)).join(",");
  const { pending, save } = useImmediateSave(label, key, (next: string) =>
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
        <Popover
          open={open}
          onOpenChange={(next) => {
            if (next) setDraft([...value]);
            else void save([...draft].sort((a, b) => a.localeCompare(b)).join(","));
            setOpen(next);
          }}
        >
          <PopoverTrigger asChild>
            <ValueTrigger pending={pending} aria-label={`${label}: ${current}`}>
              {current}
            </ValueTrigger>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-64 p-1">
            <div role="listbox" aria-label={label} aria-multiselectable="true">
              {options.map((option) => {
                const selected = draft.includes(option.value);
                return (
                  <PlainButton
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className="hover:bg-muted focus-visible:bg-muted flex min-h-8 w-full items-center gap-2 rounded-control px-2 text-left text-sm outline-none"
                    onClick={() =>
                      setDraft((prev) =>
                        selected
                          ? prev.filter((item) => item !== option.value)
                          : [...prev, option.value],
                      )
                    }
                  >
                    <span className="min-w-0 flex-1">{option.label}</span>
                    {selected && <CheckIcon aria-hidden="true" className="size-4" />}
                  </PlainButton>
                );
              })}
            </div>
          </PopoverContent>
        </Popover>
      </dd>
    </>
  );
}
