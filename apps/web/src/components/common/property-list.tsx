"use client";

import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import {
  Children,
  createContext,
  isValidElement,
  type ReactNode,
  type Ref,
  useCallback,
  useContext,
  useId,
  useRef,
  useState,
} from "react";
import { InfoHint } from "@/components/common/info-hint";
import {
  type InlineField,
  InlineTextForm,
  type InlineTextFormHandle,
} from "@/components/common/inline-text-form";
import { MultiSelect } from "@/components/common/multi-select";
import { PlainButton } from "@/components/common/plain-button";
import { Button } from "@/components/ui/button";
import { selectChevron } from "@/components/ui/field-styles";
import { RequiredMark } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { attachedTrigger } from "@/components/ui/surface";
import { useSavedToast } from "@/hooks/use-saved-toast";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate, fromDatetimeLocal, toDatetimeLocal } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { dayToUtc } from "@/lib/typed-date";
import type { Language } from "@/lib/types";
import { cn } from "@/lib/utils";

/** docs/design/ui-standard.md §1, T2 */
const FOLDED_ROWS = 3;

export const PROPERTY_ROW = "min-h-8 py-1.5 leading-5 pointer-coarse:py-3";

/** Bleeds 6px so the value stays on the column's text edge in every state. */
export const VALUE_BLEED = "-mx-1.5 w-[calc(100%+0.75rem)]";
export const VALUE_CONTROL = cn(
  "button-interaction min-h-8 min-w-0 rounded-control px-1.5 py-1.5 pointer-coarse:py-3 text-left text-sm hover:bg-row-hover",
  VALUE_BLEED,
);

/** Opening an editor closes the ones left as they were; a changed draft stays open with its buttons. */
const OpenEditors = createContext<Set<InlineTextFormHandle>>(new Set());

function useCloseUnchanged() {
  const editors = useContext(OpenEditors);
  return () => {
    for (const editor of [...editors]) editor.closeIfUnchanged();
  };
}

const CompactContext = createContext(false);

/** A list in a side column titles itself, so its rule sits level with the column beside it. */
export const SideColumn = createContext<false | Beside>(false);

/** What heads the column beside a list: a section heading, or a 36px search toolbar over a list. */
export type Beside = "section" | "toolbar";

/** docs/design/ui-standard.md §3 Records. */
export function PropertyList({
  title,
  fold = true,
  stacked = false,
  compact = false,
  className,
  children,
}: {
  /** Only read aloud: a side column shows the shared "Properties" title instead. */
  title: string;
  fold?: boolean;
  stacked?: boolean;
  /** Read-only facts inside a row or panel: text size comes from the parent. */
  compact?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const beside = useContext(SideColumn);
  const [expanded, setExpanded] = useState(false);
  const [editors] = useState(() => new Set<InlineTextFormHandle>());
  const rows = Children.toArray(children).filter(Boolean);
  const folds = fold && rows.length > FOLDED_ROWS;
  return (
    <section
      aria-label={title}
      // A size container cannot be a subgrid, which compact lists use to share columns.
      className={cn("min-w-0", !compact && "@container/properties", className)}
    >
      {beside && (
        <div
          data-panel-heading=""
          className={cn(
            "border-b",
            beside === "toolbar" ? "mb-1 pb-3 pointer-coarse:mb-0" : "mb-2 pb-2",
          )}
        >
          <h2 className="flex min-h-control items-center type-section-title">
            {t("propertiesTitle")}
          </h2>
        </div>
      )}
      <CompactContext.Provider value={compact}>
        <OpenEditors.Provider value={editors}>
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
        </OpenEditors.Provider>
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

function Label({
  children,
  htmlFor,
  required,
  hint,
}: {
  children: string;
  htmlFor?: string;
  required?: boolean;
  hint?: ReactNode;
}) {
  const compact = useContext(CompactContext);
  return (
    <dt
      className={cn(
        "text-muted-foreground",
        !compact && cn("min-w-28 text-xs", PROPERTY_ROW),
        hint && cn("flex items-start gap-1", !compact && "justify-between"),
      )}
    >
      {htmlFor ? (
        <label htmlFor={htmlFor}>
          {children}
          {/* Out of the flow: it appears on editing and must not widen the label column. */}
          {required && (
            <span className="absolute">
              <RequiredMark />
            </span>
          )}
        </label>
      ) : (
        children
      )}
      {hint && (
        // The button is taller than the line; it must not push the row open or sit below it.
        <span className="flex h-5 shrink-0 items-center">
          <InfoHint label={children}>{hint}</InfoHint>
        </span>
      )}
    </dt>
  );
}

/** Leave `children` empty for a blank value, never "—". */
export function Property({
  label,
  hint,
  children,
}: {
  label: string;
  /** A rule the value cannot show, behind an info button. */
  hint?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useLocale();
  const compact = useContext(CompactContext);
  // `undefined` is still loading, so it stays blank instead of claiming there is no value.
  const empty = children === null || children === false || children === "";
  return (
    <>
      <Label hint={hint}>{label}</Label>
      <dd
        className={cn(
          "min-w-0 wrap-anywhere",
          !compact && cn("flex items-start gap-2 text-sm", PROPERTY_ROW),
        )}
      >
        {empty ? <span className="text-muted-foreground">{t("notSet")}</span> : children}
      </dd>
    </>
  );
}

type Option = { value: string; label: string };

/** docs/design/ui-standard.md §4: `onSave` is called again with the previous value to undo. */
function useImmediateSave<T>(
  label: string,
  value: T,
  onSave: (next: T) => Promise<unknown>,
  canUndo = true,
) {
  const { t } = useLocale();
  const savedToast = useSavedToast();
  const [pending, setPending] = useState(false);
  /** Throws, for an editor that shows the failure under its field. */
  async function commit(next: T) {
    if (Object.is(next, value)) return;
    const previous = value;
    setPending(true);
    try {
      await onSave(next);
      savedToast(label, canUndo ? () => onSave(previous) : undefined);
    } finally {
      setPending(false);
    }
  }
  /** For a list or a switch, which has nowhere of its own to say it. */
  async function save(next: T) {
    try {
      await commit(next);
      return true;
    } catch (err) {
      toast.error(apiErrorText(err, t, t("actionFailedGeneric")), label);
      return false;
    }
  }
  return { pending, save, commit };
}

/** The pencil sits where a list shows its caret, so an editable value never depends on hover. */
export function ValueTrigger({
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
        "flex items-start justify-between gap-2 focus-outline",
        empty && "text-muted-foreground",
      )}
      {...props}
    >
      <span className="min-w-0 flex-1 wrap-anywhere">{empty ? t("notSet") : children}</span>
      <PencilSimpleIcon aria-hidden="true" className={cn(selectChevron, "mt-0.5")} />
    </PlainButton>
  );
}

export function SelectProperty({
  label,
  value,
  options,
  onSave,
  disabled,
  hint,
  note,
}: {
  label: string;
  value: string | null;
  options: readonly Option[];
  onSave: (next: string | null) => Promise<unknown>;
  disabled?: boolean;
  hint?: ReactNode;
  /** What has to be read before choosing, so it is not behind the info button. */
  note?: string;
}) {
  const { t } = useLocale();
  const closeUnchanged = useCloseUnchanged();
  const { pending, save } = useImmediateSave(label, value, onSave);
  const current = options.find((option) => option.value === value)?.label ?? value ?? "";
  if (disabled)
    return (
      <Property label={label} hint={hint}>
        {current}
      </Property>
    );
  return (
    <>
      <Label hint={hint}>{label}</Label>
      <dd className="min-w-0">
        <Select
          value={value ?? ""}
          disabled={pending}
          onOpenChange={(next) => next && closeUnchanged()}
          onValueChange={(next) => void save(next)}
        >
          <SelectTrigger
            aria-label={`${label}: ${current || t("notSet")}`}
            aria-busy={pending || undefined}
            className={cn(
              VALUE_CONTROL,
              attachedTrigger,
              "max-w-none items-start border-0 bg-transparent shadow-none data-[size=default]:h-auto pointer-coarse:data-[size=default]:h-control [&>svg:last-child]:mt-0.5",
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
        {note && <p className="type-meta text-pretty">{note}</p>}
      </dd>
    </>
  );
}

const dateText = (value: string | null, date: boolean | "day", language: Language) => {
  if (!value || !date) return value;
  return date === "day"
    ? formatEventDate(dayToUtc(value), language, "dateLong", "UTC")
    : formatEventDate(fromDatetimeLocal(value), language, "dateTime");
};

export function TextProperty({
  label,
  value,
  required,
  onSave,
  disabled,
  maxLength,
  multiline = false,
  hint,
  validate,
  numeric,
  date = false,
  emptyLabel,
  display,
  renderField,
  onSaved,
}: {
  label: string;
  value: string | null;
  disabled?: boolean;
  maxLength?: number;
  multiline?: boolean;
  hint?: ReactNode;
  /** Why a filled value cannot be saved. Null when it can. */
  validate?: (next: string) => string | null;
  numeric?: boolean;
  /** The value is the event's wall clock. Prefer `DateProperty`. */
  date?: boolean | "day";
  /** What a blank value means, when it means something. */
  emptyLabel?: string;
  /** What is read, when it is not the stored value. Goes with `renderField`. */
  display?: string;
  renderField?: (field: InlineField) => ReactNode;
  /** After a change is saved; Undo does not call it. */
  onSaved?: (next: string | null) => void;
} & (
  | { required: true; onSave: (next: string) => Promise<unknown> }
  | { required?: false; onSave: (next: string | null) => Promise<unknown> }
)) {
  const { t, language } = useLocale();
  const id = useId();
  const editors = useContext(OpenEditors);
  const closeUnchanged = useCloseUnchanged();
  const [editing, setEditing] = useState(false);
  const register = useCallback(
    (editor: InlineTextFormHandle | null) => {
      if (!editor) return;
      editors.add(editor);
      return () => {
        editors.delete(editor);
      };
    },
    [editors],
  );
  const returnFocus = useRef(false);
  const { pending, commit } = useImmediateSave<string | null>(
    label,
    value,
    (next) => (required ? onSave(next ?? "") : onSave(next)),
    !required || Boolean(value),
  );
  const shown = display ?? (dateText(value, date, language) || emptyLabel);
  // Locking a value someone is editing must not throw away what they typed.
  if (disabled && !editing)
    return (
      <Property label={label} hint={hint}>
        {shown ?? null}
      </Property>
    );
  return (
    <>
      <Label htmlFor={editing ? id : undefined} required={required} hint={hint}>
        {label}
      </Label>
      {/* In a narrow panel a date, its time and the buttons do not fit beside the label. */}
      <dd
        className={cn(
          "min-w-0",
          editing && date && "@max-md/properties:col-span-2",
          editing && renderField && "col-span-2",
        )}
      >
        {editing ? (
          <InlineTextForm
            ref={register}
            id={id}
            required={required}
            value={value}
            multiline={multiline}
            date={date}
            numeric={numeric}
            validate={validate}
            maxLength={maxLength}
            placeholder={emptyLabel}
            className={renderField ? undefined : VALUE_BLEED}
            // Beside the panel when the record leaves room there, inside the row otherwise.
            actionsClassName="@min-[76rem]/record:absolute @min-[76rem]/record:top-0 @min-[76rem]/record:left-full @min-[76rem]/record:pl-1"
            renderField={renderField}
            onSave={async (next) => {
              await commit(next);
              if (next !== value) onSaved?.(next);
            }}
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
            aria-label={`${label}: ${shown || t("notSet")}`}
            onClick={() => {
              closeUnchanged();
              setEditing(true);
            }}
          >
            {multiline && value ? <span className="whitespace-pre-wrap">{value}</span> : shown}
          </ValueTrigger>
        )}
      </dd>
    </>
  );
}

/** A whole number, from 1 unless `min` is 0. */
export function NumberProperty({
  value,
  min = 1,
  onSave,
  ...props
}: {
  label: string;
  value: number | null;
  /** 0 when none is a real answer. */
  min?: 0 | 1;
  disabled?: boolean;
  hint?: ReactNode;
  emptyLabel?: string;
} & (
  | { required: true; onSave: (next: number) => Promise<unknown> }
  | { required?: false; onSave: (next: number | null) => Promise<unknown> }
)) {
  const { t } = useLocale();
  const save = onSave as (next: number | null) => Promise<unknown>;
  return (
    <TextProperty
      {...props}
      numeric
      value={value === null ? null : String(value)}
      validate={(next) =>
        /^\d+$/.test(next) && Number(next) >= min
          ? null
          : t(min === 0 ? "wholeNumberFromZero" : "mustBePositiveWholeNumber")
      }
      onSave={(next: string | null) => save(next ? Number(next) : null)}
    />
  );
}

/** An instant, read and written in the event's time zone. */
export function DateProperty({
  value,
  onSave,
  ...props
}: {
  label: string;
  value: string | null;
  onSave: (next: string | null) => Promise<unknown>;
  disabled?: boolean;
  hint?: ReactNode;
  emptyLabel?: string;
}) {
  return (
    <TextProperty
      {...props}
      date
      value={toDatetimeLocal(value) || null}
      onSave={(next: string | null) => onSave(fromDatetimeLocal(next ?? ""))}
    />
  );
}

/** A day without a time, `YYYY-MM-DD`. */
export function DayProperty(props: {
  label: string;
  value: string | null;
  onSave: (next: string | null) => Promise<unknown>;
  disabled?: boolean;
  emptyLabel?: string;
}) {
  return <TextProperty {...props} date="day" />;
}

/** For a change that needs a dialog: it warns of a consequence or asks for more than the value. */
export function DialogProperty({
  label,
  value,
  onOpen,
  disabled,
  hint,
  ref,
}: {
  label: string;
  value: string | null;
  onOpen: () => void;
  disabled?: boolean;
  hint?: ReactNode;
  /** For a dialog that returns the focus itself. */
  ref?: Ref<HTMLButtonElement>;
}) {
  const { t } = useLocale();
  if (disabled)
    return (
      <Property label={label} hint={hint}>
        {value}
      </Property>
    );
  return (
    <>
      <Label hint={hint}>{label}</Label>
      <dd className="min-w-0">
        <ValueTrigger
          ref={ref}
          aria-haspopup="dialog"
          aria-label={`${label}: ${value || t("notSet")}`}
          onClick={onOpen}
        >
          {value}
        </ValueTrigger>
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
  hint,
}: {
  label: string;
  value: readonly string[];
  options: readonly Option[];
  onSave: (next: string[]) => Promise<unknown>;
  disabled?: boolean;
  hint?: ReactNode;
}) {
  const { t } = useLocale();
  const closeUnchanged = useCloseUnchanged();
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
  if (disabled)
    return (
      <Property label={label} hint={hint}>
        {current}
      </Property>
    );
  return (
    <>
      <Label hint={hint}>{label}</Label>
      <dd className="min-w-0">
        <MultiSelect
          plain
          className={VALUE_CONTROL}
          placeholder={t("notSet")}
          aria-label={`${label}: ${current || t("notSet")}`}
          options={[...options]}
          value={draft ?? [...value]}
          disabled={pending}
          onOpenChange={(next) => {
            if (!next) return;
            closeUnchanged();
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
