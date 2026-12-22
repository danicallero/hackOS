"use client";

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
import { InlineTextForm } from "@/components/common/inline-text-form";
import { MultiSelect } from "@/components/common/multi-select";
import { PlainButton } from "@/components/common/plain-button";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { attachedTrigger } from "@/components/ui/surface";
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
  "button-interaction min-h-8 min-w-0 rounded-control px-1.5 py-1.5 text-left text-sm hover:bg-muted/60",
  VALUE_BLEED,
);

/** Opening an editor closes the other instead of stacking forms. */
const OpenEditor = createContext<{
  open: string | null;
  setOpen: Dispatch<SetStateAction<string | null>>;
} | null>(null);

const CompactContext = createContext(false);

/** docs/ui-standard.md §3 Records. */
export function PropertyList({
  title,
  fold = true,
  stacked = false,
  compact = false,
  className,
  children,
}: {
  /** For assistive tech; the panel shows no heading. */
  title: string;
  fold?: boolean;
  stacked?: boolean;
  /** Read-only facts inside a row or panel: text size comes from the parent. */
  compact?: boolean;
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
      <CompactContext.Provider value={compact}>
        <OpenEditor.Provider value={{ open, setOpen }}>
          <dl
            className={cn(
              "grid gap-x-4",
              stacked
                ? "grid-cols-1 gap-y-3"
                : compact
                  ? "grid-cols-[max-content_minmax(0,1fr)] gap-y-(--space-related)"
                  : "grid-cols-[fit-content(160px)_minmax(0,1fr)]",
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
      </CompactContext.Provider>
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
  const compact = useContext(CompactContext);
  return (
    <dt
      className={cn(
        "text-muted-foreground",
        !compact && cn("min-w-28 text-xs whitespace-nowrap", PROPERTY_ROW),
      )}
    >
      {htmlFor ? <label htmlFor={htmlFor}>{children}</label> : children}
    </dt>
  );
}

/** Leave `children` empty for a blank value, never "—". */
export function Property({ label, children }: { label: string; children?: ReactNode }) {
  const compact = useContext(CompactContext);
  return (
    <>
      <Label>{label}</Label>
      <dd
        className={cn(
          "min-w-0 wrap-anywhere",
          !compact && cn("flex items-start gap-2 text-sm", PROPERTY_ROW),
        )}
      >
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
          onValueChange={(next) => void save(next)}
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
  const id = useId();
  const group = useContext(OpenEditor);
  const [soloEditing, setSoloEditing] = useState(false);
  const editing = group ? group.open === id : soloEditing;
  const setEditing = (next: boolean) => {
    if (group) group.setOpen((current) => (next ? id : current === id ? null : current));
    else setSoloEditing(next);
  };
  const returnFocus = useRef(false);
  const { pending, save } = useImmediateSave(label, value, onSave);
  if (disabled) return <Property label={label}>{value}</Property>;
  return (
    <>
      <Label htmlFor={editing ? id : undefined}>{label}</Label>
      <dd className="min-w-0">
        {editing ? (
          <InlineTextForm
            id={id}
            value={value}
            multiline={multiline}
            maxLength={maxLength}
            className={VALUE_BLEED}
            // Beside the panel when the record leaves room there, inside the row otherwise.
            actionsClassName="@min-[76rem]/record:absolute @min-[76rem]/record:top-0 @min-[76rem]/record:left-full @min-[76rem]/record:pl-1"
            onSave={save}
            onClose={(focusWithin) => {
              returnFocus.current = focusWithin;
              setEditing(false);
            }}
          />
        ) : (
          <ValueTrigger
            ref={(node) => {
              if (!node || !returnFocus.current) return;
              returnFocus.current = false;
              node.focus();
            }}
            pending={pending}
            aria-label={`${label}: ${value ?? ""}`}
            onClick={() => setEditing(true)}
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
