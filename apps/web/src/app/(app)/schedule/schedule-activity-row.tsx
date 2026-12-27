"use client";

// H59

import { useDraggable, useDroppable } from "@dnd-kit/core";
import { ACTIVITY_KINDS, isMealActivityKind } from "@hackos/shared/activity-kinds";
import { scheduleTypeLabel } from "@hackos/shared/display-labels";
import { resolveScheduleText } from "@hackos/shared/localized-text";
import { DotsSixVerticalIcon } from "@phosphor-icons/react/dist/csr/DotsSixVertical";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { StackPlusIcon } from "@phosphor-icons/react/dist/csr/StackPlus";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useCallback } from "react";
import { LIFTED_ROW } from "@/components/common/drag-handle";
import { CELL_TRIGGER, type CellSaveResult } from "@/components/common/editable-cells";
import { MoreMenu } from "@/components/common/more-menu";
import { PlainButton } from "@/components/common/plain-button";
import { StatusBadge } from "@/components/common/status-badge";
import { ScheduleLinks } from "@/components/public/schedule-links";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { TableCell, TableRow } from "@/components/ui/table";
import { HoverHint } from "@/components/ui/tooltip";
import { useAudienceRoles } from "@/hooks/use-audience-roles";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type PublicScheduleItem, type ScheduleAudience } from "@/lib/logistics";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  audienceSummary,
  EditableAudienceCell,
  EditableOwnersCell,
  EditablePublishDateCell,
  EditableScannableCell,
  EditableSelectCell,
  EditableStatusCell,
  EditableTextCell,
  EditableTimeCell,
  ScheduleStatusBadge,
} from "./schedule-cells";
import { handleScheduleGridKeyDown } from "./schedule-grid";
import {
  MAX_INLINE_ROLLED_HOURS,
  ownerNames,
  SPONSORSHIP_LABEL_KEYS,
  scheduleDuration,
  scheduleStatus,
  scheduleTimeOfDay,
  sponsorshipStates,
  timeInputValue,
  withTimeOfDayAcrossMidnight,
} from "./schedule-model";
import {
  ACTIONS_COLUMN,
  type ColumnId,
  isKeyboardColumn,
  SELECT_COLUMN,
} from "./schedule-table-config";

export function ActivityRow({
  item,
  dayKey,
  columns,
  canEdit,
  selected,
  onToggleSelected,
  onUpdate,
  onOpenEdit,
  onDuplicate,
  onDelete,
}: {
  item: PublicScheduleItem;
  dayKey: string;
  columns: ColumnId[];
  canEdit: boolean;
  selected: boolean;
  onToggleSelected: (checked: boolean) => void;
  onUpdate: (patch: Partial<PublicScheduleItem>) => void;
  onOpenEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const { t, language } = useLocale();
  const audienceRoles = useAudienceRoles();
  const { title, location } = resolveScheduleText(item, language);

  type Patch = Parameters<typeof logisticsApi.updateSchedule>[1];

  async function save(patch: Patch, errorTitle: string): Promise<boolean> {
    try {
      onUpdate(await logisticsApi.updateSchedule(item.id, patch));
      return true;
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveScheduleItem")), errorTitle);
      return false;
    }
  }

  /** Undo sends back only the fields this edit changed, as they were. */
  async function saveWithUndo(patch: Patch, before: Patch, errorTitle: string) {
    if (!(await save(patch, errorTitle))) return false;
    return {
      undo: async () => onUpdate(await logisticsApi.updateSchedule(item.id, before)),
    };
  }

  async function saveTime(field: "startsAt" | "endsAt", hhmm: string): Promise<CellSaveResult> {
    // H59: both ends go up together because the edit may roll the other one a day.
    const next = withTimeOfDayAcrossMidnight(item.startsAt, item.endsAt, field, hhmm);
    if (!next.ok) {
      return {
        error:
          next.reason === "rolledWindowTooLong"
            ? t("inlineTimeRollTooLong", { hours: MAX_INLINE_ROLLED_HOURS })
            : t("timeOfDayInvalid"),
      };
    }
    return saveWithUndo(
      { startsAt: next.startsAt, endsAt: next.endsAt },
      {
        ...(next.startsAt !== item.startsAt && { startsAt: item.startsAt }),
        ...(next.endsAt !== item.endsAt && { endsAt: item.endsAt }),
      },
      t("toastActivityTime"),
    );
  }

  const saveLocation = (next: string) =>
    saveWithUndo(
      { location: next || null },
      item.locationI18n ? { locationI18n: item.locationI18n } : { location: item.location },
      t("toastActivityLocation"),
    );

  const saveNotes = (next: string) =>
    saveWithUndo({ notes: next || null }, { notes: item.notes ?? null }, t("saveNotes"));

  const savePublishAt = (next: string | null) =>
    saveWithUndo({ publishAt: next }, { publishAt: item.publishAt }, t("toastPublishSchedule"));

  async function saveType(next: string | null): Promise<boolean> {
    if (next === (item.type ?? null)) return true;
    return save({ type: next }, t("toastActivityType"));
  }

  async function saveVisibility(next: "shown" | "hidden"): Promise<boolean> {
    if (next === (item.visibility ?? "hidden")) return true;
    return save({ visibility: next }, t("toastActivityVisibility"));
  }

  const saveAudiences = (next: ScheduleAudience[]) =>
    save({ audiences: next }, t("toastActivityAudience"));
  const saveScannable = (next: boolean) => save({ requiresScan: next }, t("toastActivityScanning"));
  const saveLiveActivity = (next: boolean) =>
    save({ liveActivityAudience: next }, t("toastActivityLiveActivity"));

  const status = scheduleStatus(item);
  const sponsorship = sponsorshipStates(item);
  // The holder is named by its mark, so its logo would say it twice.
  const links = item.claimedBy
    ? { ...item, enterprises: item.enterprises?.filter((e) => e.id !== item.claimedBy?.id) }
    : item;
  // H59
  const publishAtDisabledHint =
    item.visibility === "shown" ? t("publishDateAlreadyShownHint") : undefined;
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `item-${item.id}`,
    disabled: !canEdit,
  });
  const { setNodeRef: setDropNodeRef, isOver } = useDroppable({
    id: `row-drop-${item.id}`,
    disabled: !canEdit,
    data: { date: dayKey, label: title },
  });

  const setRowNodeRef = useCallback(
    (node: HTMLTableRowElement | null) => {
      setNodeRef(node);
      setDropNodeRef(node);
    },
    [setNodeRef, setDropNodeRef],
  );

  function renderCell(id: ColumnId) {
    switch (id) {
      case "status":
        return canEdit ? (
          <EditableStatusCell
            item={item}
            status={status}
            fieldLabel={t("statusColumn")}
            onSave={saveVisibility}
          />
        ) : (
          <ScheduleStatusBadge item={item} status={status} />
        );
      case "starts":
        return canEdit ? (
          <EditableTimeCell
            fieldLabel={t("colStarts")}
            value={timeInputValue(item.startsAt)}
            onSave={(v) => saveTime("startsAt", v)}
          />
        ) : (
          scheduleTimeOfDay(item.startsAt, language)
        );
      case "ends":
        return canEdit ? (
          <EditableTimeCell
            fieldLabel={t("endsLabel")}
            value={timeInputValue(item.endsAt)}
            onSave={(v) => saveTime("endsAt", v)}
          />
        ) : (
          scheduleTimeOfDay(item.endsAt, language)
        );
      case "duration":
        return scheduleDuration(item.startsAt, item.endsAt);
      case "type":
        return canEdit ? (
          <EditableSelectCell
            value={item.type}
            options={[...ACTIVITY_KINDS]}
            labelForOption={(value) => scheduleTypeLabel(value, t)}
            emptyLabel={t("noTypeOption")}
            fieldLabel={t("scheduleKindColumn")}
            onSave={saveType}
          />
        ) : item.type ? (
          scheduleTypeLabel(item.type, t)
        ) : null;
      case "audience":
        return canEdit ? (
          <EditableAudienceCell
            audiences={item.audiences ?? []}
            fieldLabel={t("scheduleAudienceColumn")}
            onSave={saveAudiences}
          />
        ) : (
          <HoverHint text={audienceSummary(item.audiences ?? [], t, audienceRoles.names)} whenCut>
            <span className="block truncate">
              {audienceSummary(item.audiences ?? [], t, audienceRoles.names)}
            </span>
          </HoverHint>
        );
      case "scannable":
        return canEdit ? (
          <EditableScannableCell
            checked={item.requiresScan === true}
            disabled={isMealActivityKind(item.type)}
            disabledHint={isMealActivityKind(item.type) ? t("mealsAlwaysRegistrable") : undefined}
            fieldLabel={t("scheduleScannableColumn")}
            onSave={saveScannable}
          />
        ) : item.requiresScan ? (
          t("yesLabel")
        ) : (
          t("noLabel")
        );
      case "liveActivity":
        return canEdit ? (
          <EditableScannableCell
            checked={item.liveActivityAudience === true}
            fieldLabel={t("scheduleLiveActivityColumn")}
            errorTitle={t("toastActivityLiveActivity")}
            onSave={saveLiveActivity}
          />
        ) : item.liveActivityAudience ? (
          t("yesLabel")
        ) : (
          t("noLabel")
        );
      case "publishAt":
        return canEdit && !publishAtDisabledHint ? (
          <EditablePublishDateCell
            value={item.publishAt}
            fieldLabel={t("schedulePublishDateColumn")}
            onSave={savePublishAt}
          />
        ) : canEdit ? (
          <HoverHint text={publishAtDisabledHint}>
            <span className="text-muted-foreground block truncate">{t("notSet")}</span>
          </HoverHint>
        ) : item.publishAt ? (
          formatEventDate(item.publishAt, language, "dateTime")
        ) : (
          t("notSet")
        );
      case "location":
        return canEdit ? (
          <EditableTextCell
            fieldLabel={t("locationLabel")}
            value={location ?? ""}
            onSave={saveLocation}
          />
        ) : location ? (
          <HoverHint text={location} whenCut>
            <span className="block truncate">{location}</span>
          </HoverHint>
        ) : null;
      case "item":
        return (
          <PlainButton
            type="button"
            onClick={canEdit ? onOpenEdit : undefined}
            disabled={!canEdit}
            className={canEdit ? CELL_TRIGGER : "block w-full text-left"}
          >
            {canEdit && <span className="sr-only">{t("editItemAria")}: </span>}
            <p className="truncate type-row-title">{title}</p>
            <ScheduleLinks item={links} className="mt-1" />
            {sponsorship.length > 0 && (
              <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                {sponsorship.map((state) => {
                  const label =
                    state === "held" ? item.claimedBy?.name : t(SPONSORSHIP_LABEL_KEYS[state]);
                  return state === "free" || state === "noActivity" ? (
                    <StatusBadge key={state} tone="warning" className="max-w-full">
                      <span className="truncate">{label}</span>
                    </StatusBadge>
                  ) : (
                    <span key={state} className="max-w-full truncate text-sm">
                      {label}
                    </span>
                  );
                })}
              </span>
            )}
          </PlainButton>
        );
      case "owners":
        return canEdit ? (
          <EditableOwnersCell item={item} onUpdate={onUpdate} />
        ) : ownerNames(item) ? (
          <HoverHint text={ownerNames(item)} whenCut>
            <span className="block truncate">{ownerNames(item)}</span>
          </HoverHint>
        ) : null;
      case "notes":
        return canEdit ? (
          <EditableTextCell
            fieldLabel={t("notesLabel")}
            value={item.notes ?? ""}
            onSave={saveNotes}
          />
        ) : item.notes ? (
          <HoverHint text={item.notes} whenCut>
            <span className="block truncate">{item.notes}</span>
          </HoverHint>
        ) : null;
      default:
        return null;
    }
  }

  return (
    <TableRow
      data-item-row=""
      ref={setRowNodeRef}
      data-row=""
      data-state={selected ? "selected" : undefined}
      style={
        transform
          ? {
              transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
              position: "relative",
            }
          : undefined
      }
      className={cn(isDragging && LIFTED_ROW, isOver && !isDragging && "bg-muted/50")}
    >
      {canEdit && (
        // H59: the checkbox is a grid cell so selection works from the keyboard; the drag handle is
        // not, as reordering has the Move-to-date action.
        <TableCell
          data-schedule-cell="true"
          data-schedule-row={item.id}
          data-schedule-column={SELECT_COLUMN}
        >
          <div className="flex items-center gap-0.5">
            <IconButton
              variant="ghost"
              flush="start"
              label={`${t("dragItemAria")}: ${title}`}
              className="button-static text-muted-foreground hover:bg-muted hover:text-foreground shrink-0 cursor-grab touch-none active:cursor-grabbing"
              {...attributes}
              {...listeners}
            >
              <DotsSixVerticalIcon aria-hidden="true" />
            </IconButton>
            <Checkbox
              checked={selected}
              aria-label={t("selectRowNamed", { name: title })}
              onKeyDown={handleScheduleGridKeyDown}
              data-schedule-focusable="true"
              onCheckedChange={(checked) => onToggleSelected(checked === true)}
            />
          </div>
        </TableCell>
      )}
      {columns.map((id) => (
        <TableCell
          key={id}
          data-schedule-cell={canEdit && isKeyboardColumn(id) ? "true" : undefined}
          data-schedule-row={canEdit && isKeyboardColumn(id) ? item.id : undefined}
          data-schedule-column={canEdit && isKeyboardColumn(id) ? id : undefined}
        >
          {renderCell(id)}
        </TableCell>
      ))}
      {canEdit && (
        // A grid cell so ArrowRight reaches the actions; this trigger leaves Tab to the native
        // order.
        <TableCell
          className="text-right"
          data-schedule-cell="true"
          data-schedule-row={item.id}
          data-schedule-column={ACTIONS_COLUMN}
        >
          <div className="flex justify-end gap-0.5">
            <IconButton
              variant="ghost"
              size="icon-xs"
              label={t("editRowAria", { name: title })}
              data-schedule-focusable="true"
              onKeyDown={(event) => {
                if (event.key === "Tab") return;
                handleScheduleGridKeyDown(event);
              }}
              onClick={onOpenEdit}
            >
              <PencilSimpleIcon aria-hidden="true" />
            </IconButton>
            <MoreMenu variant="ghost" size="icon-xs" label={t("rowActionsAria", { name: title })}>
              <DropdownMenuItem onSelect={onDuplicate}>
                <StackPlusIcon aria-hidden="true" />
                {t("scheduleDuplicateItem")}
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                <TrashIcon aria-hidden="true" />
                {t("deleteItemAria")}
              </DropdownMenuItem>
            </MoreMenu>
          </div>
        </TableCell>
      )}
    </TableRow>
  );
}

/**
 * A staff-only item has no visibility to report — staff sees it, nobody else
 * does, and that's already spelled out in the Audience column — so the status
 * column stays empty for it rather than repeating "Staff only" on every row.
 */
