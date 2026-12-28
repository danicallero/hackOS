"use client";

import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useEffect, useId, useRef, useState } from "react";
import { DateTimeInput } from "@/components/common/datetime-input";
import {
  CELL_FIELD,
  CELL_TRIGGER,
  CellError,
  type CellSaveResult,
  cellListOffset,
  InlineCellEditor,
  InlineSelectCell,
  InlineTextCell,
  useInlineCell,
} from "@/components/common/editable-cells";
import { editableTablePopupProps } from "@/components/common/editable-table-grid";
import { EmptyState } from "@/components/common/empty-state";
import { PlainButton } from "@/components/common/plain-button";
import { AudienceRolesStatus } from "@/components/common/rsvp-audience-select";
import { StatusBadge } from "@/components/common/status-badge";
import { type UserOption, UserPicker } from "@/components/common/user-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FieldError } from "@/components/ui/field-error";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { optionRow } from "@/components/ui/option-row";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { HoverHint } from "@/components/ui/tooltip";
import { useAudienceRoles } from "@/hooks/use-audience-roles";
import { useRefocusAfterSave } from "@/hooks/use-refocus-after-save";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate, fromDatetimeLocal, toDatetimeLocal } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type PublicScheduleItem, type ScheduleAudience } from "@/lib/logistics";
import { toast } from "@/lib/toast";
import { parseTypedTime } from "@/lib/typed-date";
import { cn } from "@/lib/utils";
import { GRID, handleScheduleGridKeyDown } from "./schedule-grid";
import {
  ownerDisplayName,
  ownerNames,
  SCHEDULE_STATUS_TONES,
  type ScheduleStatus,
  scheduleAudienceLabel,
  type scheduleStatus,
  scheduleStatusLabel,
} from "./schedule-model";

// H59

export function ScheduleStatusBadge({
  item,
  status,
}: {
  item: PublicScheduleItem;
  status: ReturnType<typeof scheduleStatus>;
}) {
  const { t, language } = useLocale();
  const badge =
    status === "public" ? (
      <span className="text-sm">{scheduleStatusLabel(status, t)}</span>
    ) : (
      <StatusBadge tone={SCHEDULE_STATUS_TONES[status]}>
        {scheduleStatusLabel(status, t)}
      </StatusBadge>
    );
  if (status === "scheduled" && item.publishAt) {
    return (
      <HoverHint text={formatEventDate(item.publishAt, language, "dateTime")}>
        <span>{badge}</span>
      </HoverHint>
    );
  }
  return badge;
}

/**
 * H59: a bare badge, as a bordered select inside the cell reads as two controls
 * (docs/design/ui-standard.md §3).
 */
export function EditableStatusCell({
  item,
  status,
  fieldLabel,
  onSave,
}: {
  item: PublicScheduleItem;
  status: ScheduleStatus;
  fieldLabel: string;
  onSave: (next: "shown" | "hidden") => Promise<boolean | undefined>;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const trigger = useRefocusAfterSave(saving);
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();

  async function change(next: string) {
    if (next !== "shown" && next !== "hidden") return;
    setError(null);
    setSaving(true);
    try {
      const result = await onSave(next);
      if (result !== false) setOpen(false);
    } catch (err) {
      setError(apiErrorText(err, t, t("couldNotSaveScheduleItem")));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <CellError
        anchor={trigger}
        error={error}
        errorId={errorId}
        onDismiss={() => setError(null)}
      />
      <DropdownMenu
        open={open}
        onOpenChange={(next) => {
          if (saving) return;
          if (next) setError(null);
          setOpen(next);
        }}
      >
        <DropdownMenuTrigger asChild>
          <PlainButton
            ref={trigger}
            type="button"
            disabled={saving}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            {...editableTablePopupProps(GRID, { open, onOpen: () => setOpen(true) })}
            className={CELL_TRIGGER}
          >
            <span className="sr-only">{t("editScheduleFieldAria", { field: fieldLabel })}: </span>
            <ScheduleStatusBadge item={item} status={status} />
          </PlainButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" sideOffset={cellListOffset(trigger.current)}>
          <DropdownMenuRadioGroup
            value={item.visibility ?? "hidden"}
            onValueChange={(next) => void change(next)}
          >
            <DropdownMenuRadioItem value="shown">{t("shownOption")}</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="hidden">{t("hiddenOption")}</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

/** H59 */
export function EditableTextCell(props: {
  value: string;
  fieldLabel: string;
  onSave: (next: string) => Promise<CellSaveResult>;
}) {
  const { t } = useLocale();
  return <InlineTextCell {...props} grid={GRID} errorMessage={t("couldNotSaveScheduleItem")} />;
}

/**
 * Not `<input type="time">`: its 12/24h rendering follows the OS locale, so it cannot guarantee
 * a 24-hour clock.
 */
export function EditableTimeCell(props: {
  value: string;
  fieldLabel: string;
  onSave: (next: string) => Promise<CellSaveResult>;
}) {
  const { t } = useLocale();
  return (
    <InlineTextCell
      {...props}
      grid={GRID}
      required
      parse={parseTypedTime}
      invalidMessage={t("timeOfDayInvalid")}
      inputMode="numeric"
      inputPlaceholder="HH:MM"
      errorMessage={t("couldNotSaveScheduleItem")}
    />
  );
}

export function EditableSelectCell(props: {
  value: string | null | undefined;
  options: string[];
  labelForOption: (value: string) => string;
  emptyLabel: string;
  fieldLabel: string;
  onSave: (next: string | null) => Promise<boolean | undefined>;
}) {
  const { t } = useLocale();
  return <InlineSelectCell {...props} grid={GRID} errorMessage={t("couldNotSaveScheduleItem")} />;
}

export function audienceSummary(
  audiences: ScheduleAudience[],
  t: ReturnType<typeof useLocale>["t"],
  roleNames?: ReadonlyMap<number, string>,
): string {
  if (audiences.length === 0) return t("audienceEveryone");
  return audiences.map((audience) => scheduleAudienceLabel(audience, t, roleNames)).join(", ");
}

export function EditableAudienceCell({
  audiences,
  fieldLabel,
  onSave,
}: {
  audiences: ScheduleAudience[];
  fieldLabel: string;
  onSave: (next: ScheduleAudience[]) => Promise<boolean | undefined>;
}) {
  const { t } = useLocale();
  const audienceRoles = useAudienceRoles();
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ScheduleAudience[]>(audiences);
  const [saving, setSaving] = useState(false);
  const trigger = useRefocusAfterSave(saving);
  const [error, setError] = useState<string | null>(null);

  function setPopoverOpen(next: boolean) {
    if (next) {
      setDraft(audiences);
      setError(null);
    }
    setOpen(next);
  }

  function toggle(audience: ScheduleAudience, checked: boolean) {
    setDraft((current) => {
      const next = new Set(current);
      if (checked) next.add(audience);
      else next.delete(audience);
      return [...next];
    });
  }

  async function apply() {
    setError(null);
    setSaving(true);
    try {
      const result = await onSave(draft);
      if (result !== false) setOpen(false);
    } catch (err) {
      setError(apiErrorText(err, t, t("couldNotSaveScheduleItem")));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Popover open={open} onOpenChange={setPopoverOpen}>
      <HoverHint text={audienceSummary(audiences, t, audienceRoles.names)} whenCut>
        <PopoverTrigger asChild>
          <PlainButton
            ref={trigger}
            type="button"
            disabled={saving}
            className={cn(CELL_TRIGGER, "truncate")}
            {...editableTablePopupProps(GRID, { open, onOpen: () => setPopoverOpen(true) })}
          >
            <span className="sr-only">{t("editScheduleFieldAria", { field: fieldLabel })}: </span>
            {audienceSummary(audiences, t, audienceRoles.names)}
          </PlainButton>
        </PopoverTrigger>
      </HoverHint>
      <PopoverContent
        align="start"
        sideOffset={cellListOffset(trigger.current)}
        aria-label={fieldLabel}
        className="w-80 space-y-3"
      >
        <div className="-mx-2 -mt-2 max-h-64 overflow-y-auto">
          <AudienceRolesStatus audienceRoles={audienceRoles} />
          {audienceRoles.roles
            .map((role) => ({ value: `role:${role.id}` as ScheduleAudience, label: role.name }))
            .map(({ value, label }) => (
              <Label
                key={value}
                htmlFor={`${inputId}-${value}`}
                className={cn(optionRow, "font-normal wrap-anywhere hover:bg-accent")}
              >
                <Checkbox
                  id={`${inputId}-${value}`}
                  checked={draft.includes(value)}
                  disabled={saving}
                  onCheckedChange={(checked) => toggle(value, checked === true)}
                />
                {label}
              </Label>
            ))}
        </div>
        {error && <FieldError>{error}</FieldError>}
        <div className="flex justify-end gap-2 border-t pt-3">
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            {t("cancel")}
          </Button>
          <Button type="button" disabled={saving} onClick={() => void apply()} loading={saving}>
            {t("saveChanges")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function EditableScannableCell({
  checked,
  disabled = false,
  disabledHint,
  fieldLabel,
  onSave,
}: {
  checked: boolean;
  disabled?: boolean;
  disabledHint?: string;
  fieldLabel: string;
  onSave: (next: boolean) => Promise<boolean | undefined>;
}) {
  const { t } = useLocale();
  const inputId = useId();
  const [saving, setSaving] = useState(false);
  const control = useRefocusAfterSave(saving);
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();

  async function change(next: boolean) {
    setError(null);
    setSaving(true);
    try {
      await onSave(next);
    } catch (err) {
      setError(apiErrorText(err, t, t("couldNotSaveScheduleItem")));
    } finally {
      setSaving(false);
    }
  }

  return (
    <HoverHint text={disabledHint}>
      <div className="flex min-h-control items-center gap-2 text-sm">
        <CellError
          anchor={control}
          error={error}
          errorId={errorId}
          onDismiss={() => setError(null)}
        />
        <Checkbox
          ref={control}
          id={inputId}
          checked={checked}
          disabled={disabled || saving}
          aria-label={fieldLabel}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onKeyDown={handleScheduleGridKeyDown}
          onCheckedChange={(next) => void change(next === true)}
          data-schedule-focusable="true"
        />
        <Label htmlFor={inputId}>{checked ? t("yesLabel") : t("noLabel")}</Label>
      </div>
    </HoverHint>
  );
}

export function EditablePublishDateCell({
  value,
  fieldLabel,
  onSave,
}: {
  value: string | null;
  fieldLabel: string;
  onSave: (next: string | null) => Promise<CellSaveResult>;
}) {
  const { t, language } = useLocale();
  const { fieldProps, ...editor } = useInlineCell({
    grid: GRID,
    fieldLabel,
    value: toDatetimeLocal(value),
    parse: (draft) => (draft === "" || fromDatetimeLocal(draft) ? draft : null),
    invalidMessage: t("dateTimeIncomplete"),
    errorMessage: t("couldNotSaveScheduleItem"),
    onSave: (next) => onSave(fromDatetimeLocal(next)),
  });
  const fields = useRef<HTMLDivElement>(null);
  // The date and time inputs correct each other on blur, after this render's draft.
  const draft = useRef(editor.draft);
  draft.current = editor.draft;

  useEffect(() => {
    if (!editor.editing) return;
    fields.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    fields.current?.querySelector("input")?.focus();
  }, [editor.editing]);

  function change(next: string) {
    draft.current = next;
    editor.change(next);
  }

  /** A half-typed date keeps its last valid value, which is not what the field says. */
  function commit() {
    const inputs = [...(fields.current?.querySelectorAll("input") ?? [])];
    return editor.commit(
      draft.current,
      inputs.every((input) => input.validity.valid),
    );
  }

  if (!editor.editing) {
    return (
      <PlainButton
        type="button"
        onClick={editor.open}
        {...editableTablePopupProps(GRID, { open: false, onOpen: editor.open })}
        className={cn(CELL_TRIGGER, "truncate")}
      >
        <span className="sr-only">{t("editScheduleFieldAria", { field: fieldLabel })}: </span>
        {value ? formatEventDate(value, language, "dateTime") : t("notSet")}
      </PlainButton>
    );
  }

  return (
    <InlineCellEditor
      ref={fields}
      error={editor.error}
      errorId={editor.errorId}
      line
      minWidth="20rem"
      actions={(frame) => editor.actions(commit, frame)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) editor.leave();
      }}
      onKeyDown={(event) => {
        const inputs = event.currentTarget.querySelectorAll("input");
        const edge = event.shiftKey ? inputs[0] : inputs[inputs.length - 1];
        const onField = event.target instanceof HTMLInputElement;
        editor.handleKeyDown(event, commit, {
          navigates: onField && (event.key !== "Tab" || event.target === edge),
          commits: onField,
        });
      }}
    >
      <DateTimeInput
        {...fieldProps}
        explains={false}
        value={editor.draft}
        onChange={change}
        data-schedule-focusable="true"
        className={CELL_FIELD}
      />
    </InlineCellEditor>
  );
}

/** H59 */
export function EditableOwnersCell({
  item,
  onUpdate,
}: {
  item: PublicScheduleItem;
  onUpdate: (patch: Partial<PublicScheduleItem>) => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [freeTextName, setFreeTextName] = useState("");
  const [pending, setPending] = useState<"person" | "name" | number | null>(null);
  const [missing, setMissing] = useState<"person" | "name" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = pending !== null;
  const trigger = useRef<HTMLButtonElement>(null);
  const errorId = useId();
  const owners = item.owners ?? [];

  const ownerUserIds = new Set(owners.flatMap((o) => (o.userId ? [o.userId] : [])));
  async function searchAvailableUsers(query: string): Promise<UserOption[]> {
    try {
      const r = await logisticsApi.scheduleOwnerCandidates(query);
      return r.users.filter((u) => !ownerUserIds.has(u.id));
    } catch (err) {
      if (err instanceof ApiError && err.status === 403)
        toast.error(t("needScheduleManageSearch"), t("toastFindUsers"));
      else toast.error(t("searchFailed"), t("toastFindUsers"));
      return [];
    }
  }

  async function refresh() {
    const r = await logisticsApi.scheduleOwners(item.id);
    onUpdate({ owners: r.owners });
  }

  async function add(input: { userId: number } | { freeTextName: string }) {
    setMissing(null);
    setError(null);
    setPending("userId" in input ? "person" : "name");
    try {
      await logisticsApi.addScheduleOwner(item.id, input);
      setSelectedUserId("");
      setFreeTextName("");
      await refresh();
    } catch (err) {
      // #1118
      setError(apiErrorText(err, t, t("couldNotAddUser")));
    } finally {
      setPending(null);
    }
  }

  async function remove(ownerId: number) {
    setError(null);
    setPending(ownerId);
    try {
      await logisticsApi.removeScheduleOwner(item.id, ownerId);
      await refresh();
    } catch (err) {
      setError(apiErrorText(err, t, t("couldNotRemoveUser")));
    } finally {
      setPending(null);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <HoverHint text={ownerNames(item)} whenCut>
        <PopoverTrigger asChild>
          <PlainButton
            ref={trigger}
            type="button"
            className={cn(CELL_TRIGGER, "truncate")}
            {...editableTablePopupProps(GRID, { open, onOpen: () => setOpen(true) })}
          >
            <span className="sr-only">
              {t("editScheduleFieldAria", { field: t("ownersLabel") })}:{" "}
            </span>
            {ownerNames(item) || <span className="text-muted-foreground">{t("noOwnersYet")}</span>}
          </PlainButton>
        </PopoverTrigger>
      </HoverHint>
      <PopoverContent
        align="start"
        sideOffset={cellListOffset(trigger.current)}
        aria-label={t("ownersLabel")}
        className="w-80 space-y-3"
      >
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          <UserPicker
            value={selectedUserId}
            onChange={(value) => {
              setSelectedUserId(value);
              setMissing(null);
            }}
            aria-invalid={missing === "person"}
            aria-describedby={missing === "person" ? errorId : undefined}
            search={searchAvailableUsers}
            minQueryLength={2}
          />
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() =>
              selectedUserId ? add({ userId: Number(selectedUserId) }) : setMissing("person")
            }
            loading={pending === "person"}
          >
            {t("addPerson")}
          </Button>
          {missing === "person" && (
            <FieldError id={errorId} className="sm:col-span-2">
              {t("personRequired")}
            </FieldError>
          )}
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          <Input
            value={freeTextName}
            onChange={(e) => {
              setFreeTextName(e.target.value);
              setMissing(null);
            }}
            aria-invalid={missing === "name"}
            aria-describedby={missing === "name" ? errorId : undefined}
            placeholder={t("ownerFreeTextPlaceholder")}
            aria-label={t("ownerFreeTextPlaceholder")}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (freeTextName.trim()) void add({ freeTextName: freeTextName.trim() });
              }
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() =>
              freeTextName.trim() ? add({ freeTextName: freeTextName.trim() }) : setMissing("name")
            }
            loading={pending === "name"}
          >
            {t("addNameAction")}
          </Button>
          {missing === "name" && (
            <FieldError id={errorId} className="sm:col-span-2">
              {t("nameRequired")}
            </FieldError>
          )}
        </div>
        {error && <FieldError>{error}</FieldError>}
        {owners.length === 0 ? (
          <EmptyState art="contacts" inline title={t("noOwnersYet")} />
        ) : (
          <ul className="space-y-1">
            {owners.map((owner) => (
              <li key={owner.id} className="flex items-center justify-between gap-2 text-sm">
                {ownerDisplayName(owner) || t("noOwnersYet")}
                <IconButton
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  label={t("removeItemLabel", {
                    name: ownerDisplayName(owner) || t("noOwnersYet"),
                  })}
                  disabled={busy}
                  onClick={() => remove(owner.id)}
                  loading={pending === owner.id}
                >
                  <XIcon aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
