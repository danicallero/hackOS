"use client";

import { FloppyDiskIcon } from "@phosphor-icons/react/dist/csr/FloppyDisk";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import {
  Children,
  createContext,
  type Dispatch,
  isValidElement,
  type ReactNode,
  type SetStateAction,
  useContext,
  useId,
  useRef,
  useState,
} from "react";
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
import { attachedTrigger } from "@/components/ui/surface";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

/** docs/ui-standard.md §1, T2 */
const FOLDED_ROWS = 3;
const UNDO_MS = 6_000;

export const PROPERTY_ROW = "min-h-8 py-1.5 leading-5";

/** Bleeds 6px so the value stays on the column's text edge in every state. */
const VALUE_BLEED = "-mx-1.5 w-[calc(100%+0.75rem)]";
const VALUE_CONTROL = cn(
  "button-interaction min-h-8 min-w-0 rounded-control px-1.5 py-1.5 text-left text-sm leading-5 hover:bg-muted/60",
  VALUE_BLEED,
);
/** 5px plus the border equals the value's 6px, so opening the editor does not move the text. */
const VALUE_FIELD = "min-h-8 p-[5px] leading-5 shadow-none focus-visible:ring-1";

/** Opening an editor closes the other instead of stacking forms. */
const OpenEditor = createContext<{
  open: string | null;
  setOpen: Dispatch<SetStateAction<string | null>>;
} | null>(null);

/** docs/ui-standard.md §3 Records. */
export function PropertyList({
  title,
  fold = true,
  stacked = false,
  className,
  children,
}: {
  /** For assistive tech; the panel shows no heading. */
  title: string;
  fold?: boolean;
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
              key={isValidElement(row) ? row.key : index}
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

/** Leave `children` empty for a blank value, never "—". */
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

/** docs/ui-standard.md §4: `onSave` is called again with the previous value to undo. */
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
        VALUE_CONTROL,
        "flex items-center wrap-anywhere focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-2",
        empty && "text-muted-foreground",
      )}
      {...props}
    >
      {empty ? t("notSet") : children}
    </PlainButton>
  );
}

/** A Radix item cannot hold an empty value. */
const CLEAR_VALUE = "__clear__";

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
          onOpenChange={(next) => next && group?.setOpen(null)}
          onValueChange={(next) => void save(next === CLEAR_VALUE ? null : next)}
        >
          <SelectTrigger
            aria-label={`${label}: ${current}`}
            aria-busy={pending || undefined}
            className={cn(
              VALUE_CONTROL,
              attachedTrigger,
              "max-w-none border-0 bg-transparent shadow-none data-[size=default]:h-auto pointer-coarse:data-[size=default]:h-control",
            )}
          >
            <SelectValue placeholder={t("notSet")}>{current}</SelectValue>
          </SelectTrigger>
          <SelectContent attached>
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
  const setEditing = (next: boolean) => {
    if (group) group.setOpen((current) => (next ? id : current === id ? null : current));
    else setSoloEditing(next);
  };
  const [draft, setDraft] = useState(value ?? "");
  const returnFocus = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const close = () => {
    // A save can finish after the person has moved on to another control.
    const focused = document.activeElement;
    returnFocus.current = focused === document.body || Boolean(form.current?.contains(focused));
    setEditing(false);
  };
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
        close();
      }
    },
    onFocus: (event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const end = event.currentTarget.value.length;
      event.currentTarget.setSelectionRange(end, end);
    },
  };
  return (
    <>
      <Label htmlFor={editing ? id : undefined}>{label}</Label>
      <dd className="min-w-0">
        {editing ? (
          <form
            ref={form}
            className={cn("relative flex items-start gap-1", VALUE_BLEED)}
            onSubmit={async (event) => {
              event.preventDefault();
              if (await save(draft.trim() || null)) close();
            }}
          >
            {multiline ? (
              <Textarea {...control} rows={1} className={cn(VALUE_FIELD, "resize-none")} />
            ) : (
              <Input {...control} className={cn(VALUE_FIELD, "data-[size=default]:h-auto")} />
            )}
            {/* Beside the panel when the record leaves room there, inside the row otherwise. */}
            <div className="flex h-8 shrink-0 items-center gap-1 @min-[76rem]/record:absolute @min-[76rem]/record:top-0 @min-[76rem]/record:left-full @min-[76rem]/record:pl-1">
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
        ) : (
          <ValueTrigger
            ref={(node) => {
              if (!node || !returnFocus.current) return;
              returnFocus.current = false;
              node.focus();
            }}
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

/** Picks collect while open and save once on close. */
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
  const { t } = useLocale();
  const group = useContext(OpenEditor);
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
          plain
          className={VALUE_CONTROL}
          placeholder={t("notSet")}
          aria-label={`${label}: ${current}`}
          options={[...options]}
          value={draft ?? [...value]}
          disabled={pending}
          onOpenChange={(next) => {
            if (!next) return;
            group?.setOpen(null);
            setDraft([...value]);
          }}
          onChange={setDraft}
          onBlur={() => {
            if (draft) void save(key(draft)).then(() => setDraft(null));
          }}
        />
      </dd>
    </>
  );
}
