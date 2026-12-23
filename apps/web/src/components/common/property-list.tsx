"use client";

import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import {
  Children,
  createContext,
  isValidElement,
  type ReactNode,
  useCallback,
  useContext,
  useId,
  useRef,
  useState,
} from "react";
import { InlineTextForm, type InlineTextFormHandle } from "@/components/common/inline-text-form";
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
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

/** docs/ui-standard.md §1, T2 */
const FOLDED_ROWS = 3;

export const PROPERTY_ROW = "min-h-8 py-1.5 leading-5";

/** Bleeds 6px so the value stays on the column's text edge in every state. */
const VALUE_BLEED = "-mx-1.5 w-[calc(100%+0.75rem)]";
const VALUE_CONTROL = cn(
  "button-interaction min-h-8 min-w-0 rounded-control px-1.5 py-1.5 text-left text-sm hover:bg-muted/60",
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
  const [editors] = useState(() => new Set<InlineTextFormHandle>());
  const rows = Children.toArray(children).filter(Boolean);
  const folds = fold && rows.length > FOLDED_ROWS;
  return (
    <section aria-label={title} className={cn("min-w-0", className)}>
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
}: {
  children: ReactNode;
  htmlFor?: string;
  required?: boolean;
}) {
  const compact = useContext(CompactContext);
  return (
    <dt
      className={cn(
        "text-muted-foreground",
        !compact && cn("min-w-28 text-xs whitespace-nowrap", PROPERTY_ROW),
      )}
    >
      {htmlFor ? (
        <label htmlFor={htmlFor}>
          {children}
          {required && <RequiredMark />}
        </label>
      ) : (
        children
      )}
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
function useImmediateSave<T>(
  label: string,
  value: T,
  onSave: (next: T) => Promise<unknown>,
  canUndo = true,
) {
  const { t } = useLocale();
  const savedToast = useSavedToast();
  const [pending, setPending] = useState(false);
  async function save(next: T) {
    if (Object.is(next, value)) return true;
    const previous = value;
    setPending(true);
    try {
      await onSave(next);
      savedToast(label, canUndo ? () => onSave(previous) : undefined);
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

/** The pencil sits where a list shows its caret, so an editable value never depends on hover. */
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
        "flex items-start justify-between gap-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-2",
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
}: {
  label: string;
  value: string | null;
  options: readonly Option[];
  onSave: (next: string | null) => Promise<unknown>;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const closeUnchanged = useCloseUnchanged();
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
          onOpenChange={(next) => next && closeUnchanged()}
          onValueChange={(next) => void save(next)}
        >
          <SelectTrigger
            aria-label={`${label}: ${current || t("notSet")}`}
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
  required,
  onSave,
  disabled,
  maxLength,
  multiline = false,
}: {
  label: string;
  value: string | null;
  disabled?: boolean;
  maxLength?: number;
  multiline?: boolean;
} & (
  | { required: true; onSave: (next: string) => Promise<unknown> }
  | { required?: false; onSave: (next: string | null) => Promise<unknown> }
)) {
  const { t } = useLocale();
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
  const { pending, save } = useImmediateSave<string | null>(
    label,
    value,
    (next) => (required ? onSave(next ?? "") : onSave(next)),
    !required || Boolean(value),
  );
  if (disabled) return <Property label={label}>{value}</Property>;
  return (
    <>
      <Label htmlFor={editing ? id : undefined} required={required}>
        {label}
      </Label>
      <dd className="min-w-0">
        {editing ? (
          <InlineTextForm
            ref={register}
            id={id}
            required={required}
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
            aria-label={`${label}: ${value || t("notSet")}`}
            onClick={() => {
              closeUnchanged();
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
  if (disabled) return <Property label={label}>{current}</Property>;
  return (
    <>
      <Label>{label}</Label>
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
