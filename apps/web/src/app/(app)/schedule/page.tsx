"use client";

// H48, H59: participants use /timetable; never fall back to its public feed here.

import type { DragEndEvent } from "@dnd-kit/core";
import type { ActivityKind } from "@hackos/shared/activity-kinds";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { resolveScheduleText } from "@hackos/shared/localized-text";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { EyeSlashIcon } from "@phosphor-icons/react/dist/csr/EyeSlash";
import { HandshakeIcon } from "@phosphor-icons/react/dist/csr/Handshake";
import { redirect, useSearchParams } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { AlertModal } from "@/components/common/alert-modal";
import { EmptyState } from "@/components/common/empty-state";
import { ListToolbar } from "@/components/common/list-toolbar";
import { LoadFailure } from "@/components/common/load-failure";
import { ObjectViewsNav } from "@/components/common/object-views-nav";
import { PageLayout } from "@/components/common/page-layout";
import { SkeletonCell } from "@/components/common/skeletons";
import { SortableArea } from "@/components/common/sortable-area";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useRowFocusRecovery } from "@/hooks/use-row-focus-recovery";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { scheduleResource } from "@/lib/list-resources";
import { logisticsApi, type PublicScheduleItem, type ScheduleAudience } from "@/lib/logistics";
import { allowedViews, PROGRAMME_VIEWS, resolveView } from "@/lib/object-views";
import { peekServerState } from "@/lib/server-state";
import { useCan, useSessionContext } from "@/lib/session";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import { toast } from "@/lib/toast";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { InsertRowDivider } from "./insert-row-divider";
import { ProgrammeView } from "./programme-views";
import { useSavedTranslationReview } from "./saved-translation-review";
import { ActivityRow } from "./schedule-activity-row";
import { ScheduleCalendar } from "./schedule-calendar";
import {
  ScheduleAddDay,
  ScheduleCreateModal,
  ScheduleViewSwitch,
  useScheduleView,
} from "./schedule-calendar-controls";
import { BulkSchedulePopover, MoveToDateModal, useScheduleFilters } from "./schedule-dialogs";
import { cleanScheduleForm, emptyScheduleForm } from "./schedule-form-modal";
import { ScheduleHeader } from "./schedule-header";
import { ScheduleItemEditors } from "./schedule-item-editors";
import {
  type DayGroup,
  draftWindowBetween,
  groupByDay,
  type ScheduleDraft,
  SPONSORSHIP_LABEL_KEYS,
  SPONSORSHIP_STATES,
  type SponsorshipState,
  scheduleDayKey,
  scheduleDayLabel,
  withDate,
} from "./schedule-model";
import { DayGroupHeaderRow, DraftActivityRow, NewDayDropzoneRow } from "./schedule-rows";
import {
  ColumnConfigPopover,
  type ColumnId,
  ColumnLabel,
  measureSheetTop,
  REQUIRED_COLUMNS,
  ResizableHead,
  sheetFrame,
  useScheduleTableConfig,
} from "./schedule-table-config";
import { useBulkVisibility } from "./use-bulk-visibility";
import { useScheduleList } from "./use-schedule-list";
import { useScheduleLoader } from "./use-schedule-loader";

export default function SchedulePage() {
  const { t } = useLocale();
  const canEdit = useCan(CAPABILITIES.SCHEDULE_MANAGE);
  const { me, canAny } = useSessionContext();
  const requested = useSearchParams().get("view");
  const current = resolveView(allowedViews(PROGRAMME_VIEWS, canAny), requested);

  if (!current) {
    // H68
    if (me?.isSponsorRep) redirect(sponsorLogisticsHref("schedule"));
    return <AccessDenied ask={t("scheduleAccessDeniedDesc")} />;
  }
  const nav = (
    <ObjectViewsNav views={PROGRAMME_VIEWS} current={current.id} label={t("programmeViews")} />
  );
  if (current.id === "all") return <ManageSchedule canEdit={canEdit} nav={nav} />;
  return <ProgrammeView key={current.id} view={current.id} nav={nav} />;
}

function ManageSchedule({ canEdit, nav }: { canEdit: boolean; nav: React.ReactNode }) {
  const { t, language } = useLocale();

  const [items, setItems] = useState<PublicScheduleItem[] | null>(
    () => peekServerState<{ items: PublicScheduleItem[] }>(scheduleResource.key)?.items ?? null,
  );
  const [error, setError] = useState<unknown>(null);
  const [query, setQuery] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [calendarRange, setCalendarRange] = useState<{ startsAt: string; endsAt: string } | null>(
    null,
  );
  const [view, chooseView] = useScheduleView();
  const [extraDay, setExtraDay] = useState("");
  const [editingItem, setEditingItem] = useState<PublicScheduleItem | null>(null);
  const [duplicatingItem, setDuplicatingItem] = useState<PublicScheduleItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<PublicScheduleItem | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [tableConfig, setTableConfig] = useScheduleTableConfig();
  const [audienceFilter, setAudienceFilter] = useState<Set<ScheduleAudience>>(new Set());
  const [everyoneFilter, setEveryoneFilter] = useState(false);
  const [kindFilter, setKindFilter] = useState<Set<ActivityKind>>(new Set());
  const [sponsorFilter, setSponsorFilter] = useState<Set<SponsorshipState>>(new Set());
  const [collapsedDays, setCollapsedDays] = useState<Set<string>>(new Set());
  const [liveWidths, setLiveWidths] = useState<Partial<Record<ColumnId, number>>>({});
  const columnWidths = useMemo(
    () => ({ ...tableConfig.widths, ...liveWidths }),
    [tableConfig.widths, liveWidths],
  );

  const handleColumnResize = useCallback((id: ColumnId, width: number) => {
    setLiveWidths((prev) => ({ ...prev, [id]: width }));
  }, []);

  const handleColumnResizeEnd = useCallback(
    (id: ColumnId, width: number) => {
      setTableConfig({ ...tableConfig, widths: { ...tableConfig.widths, [id]: width } });
      setLiveWidths((prev) => {
        const { [id]: _removed, ...rest } = prev;
        return rest;
      });
    },
    [tableConfig, setTableConfig],
  );

  // The Translations page links to the editor of one activity (H50).
  const linked = Number(useSearchParams().get("edit"));
  useEffect(() => {
    if (!linked || !items || !canEdit) return;
    setEditingItem(items.find((item) => item.id === linked) ?? null);
    const url = new URL(window.location.href);
    url.searchParams.delete("edit");
    window.history.replaceState(null, "", url);
  }, [linked, items, canEdit]);

  const load = useScheduleLoader({
    canRead: true,
    setItems,
    setError,
    setSelectedIds,
    setEditingItem,
  });
  const translations = useSavedTranslationReview(() => void load());
  const { changing, bulkVisibility } = useBulkVisibility({ items, selectedIds, load, setBusy });

  const updateItem = useCallback((id: number, patch: Partial<PublicScheduleItem>) => {
    setItems((prev) => prev?.map((it) => (it.id === id ? { ...it, ...patch } : it)) ?? prev);
  }, []);

  const [moveToDateItem, setMoveToDateItem] = useState<PublicScheduleItem | null>(null);
  const {
    open: createVisible,
    value: creating,
    key: createKey,
  } = useOverlayPresence(createOpen ? { range: calendarRange } : null);
  const { open: deleteOpen, value: deleted, key: deleteKey } = useOverlayPresence(deletingItem);
  const { open: moveOpen, value: moved, key: moveKey } = useOverlayPresence(moveToDateItem);

  // H59: both ends shift in one PATCH to satisfy date validation.
  const moveItemToDate = useCallback(
    async (item: PublicScheduleItem, targetDate: string) => {
      const nextStartsAt = withDate(item.startsAt, targetDate);
      const durationMs = new Date(item.endsAt).getTime() - new Date(item.startsAt).getTime();
      const nextEndsAt =
        nextStartsAt && Number.isFinite(durationMs)
          ? new Date(new Date(nextStartsAt).getTime() + durationMs).toISOString()
          : null;
      if (!nextStartsAt || !nextEndsAt) return;
      if (nextStartsAt === item.startsAt && nextEndsAt === item.endsAt) return;
      try {
        const updated = await logisticsApi.updateSchedule(item.id, {
          startsAt: nextStartsAt,
          endsAt: nextEndsAt,
        });
        updateItem(item.id, updated);
      } catch (err) {
        toast.error(apiErrorText(err, t, t("couldNotMoveScheduleItem")), t("toastMoveActivity"));
      }
    },
    [t, updateItem],
  );

  function onRowDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || !items) return;
    const itemId = Number(String(active.id).replace(/^item-/, ""));
    const item = items.find((i) => i.id === itemId);
    if (!item) return;
    const overId = String(over.id);
    if (overId === "new-day-dropzone") {
      setMoveToDateItem(item);
      return;
    }
    const targetDate = (over.data.current as { date?: string } | undefined)?.date;
    if (targetDate) void moveItemToDate(item, targetDate);
  }

  const listed = useScheduleList(items, {
    query,
    audienceFilter,
    everyoneFilter,
    kindFilter,
    sponsorFilter,
  });
  // Counted over the whole programme: a filtered-out item still runs at that time.

  const groups = useMemo(() => groupByDay(listed, language), [listed, language]);
  const sheetRef = useRef<HTMLDivElement>(null);
  const shownRows = groups.flatMap((group) =>
    collapsedDays.has(group.date) ? [] : group.items.map((item) => String(item.id)),
  );
  useRowFocusRecovery(sheetRef, shownRows, items !== null);
  const visibleColumns = tableConfig.order.filter(
    (id) => REQUIRED_COLUMNS.includes(id) || !tableConfig.hidden.includes(id),
  );
  // H59: without an intrinsic min-width, fixed layout inflates columns in Firefox.
  const minWidth = visibleColumns.reduce((sum, id) => sum + columnWidths[id], canEdit ? 184 : 0);

  // H59: a day key without a group creates a new date section.
  const [draft, setDraft] = useState<ScheduleDraft | null>(null);
  const [newDayOpen, setNewDayOpen] = useState(false);
  const draftIsNewDay = draft !== null && !groups.some((group) => group.date === draft.dayKey);

  const openDraft = useCallback((group: DayGroup, index: number) => {
    const previous = index > 0 ? group.items[index - 1] : null;
    const next = index < group.items.length ? group.items[index] : null;
    const window = draftWindowBetween(previous?.endsAt ?? null, next?.startsAt ?? null, group.date);
    if (!window) return;
    setNewDayOpen(false);
    setDraft({ dayKey: group.date, index, ...window });
  }, []);

  const openDraftOnNewDay = useCallback((dayKey: string) => {
    const window = draftWindowBetween(null, null, dayKey);
    if (!window) return;
    setNewDayOpen(false);
    setDraft({ dayKey, index: 0, ...window });
  }, []);

  const createDraft = useCallback(
    async (title: string) => {
      if (!draft) return;
      setBusy(true);
      try {
        await logisticsApi.createSchedule(
          cleanScheduleForm({
            ...emptyScheduleForm(language),
            title,
            startsAt: draft.startsAt,
            endsAt: draft.endsAt,
          }),
        );
        toast.success(t("scheduleItemCreated"), { compactTitle: t("toastCreateActivity") });
        setDraft(null);
        load();
      } catch (err) {
        toast.error(apiErrorText(err, t, t("couldNotSaveScheduleItem")), t("toastSaveActivity"));
      } finally {
        setBusy(false);
      }
    },
    [draft, language, load, t],
  );

  function renderInsertSlot(group: DayGroup, index: number) {
    if (draft && !draftIsNewDay && draft.dayKey === group.date && draft.index === index) {
      return (
        <DraftActivityRow
          colSpan={visibleColumns.length + 2}
          draft={draft}
          saving={busy}
          onCancel={() => setDraft(null)}
          onCreate={createDraft}
        />
      );
    }
    return (
      <InsertRowDivider
        label={t("insertActivityHere")}
        colSpan={visibleColumns.length + 2}
        onInsert={() => openDraft(group, index)}
      />
    );
  }

  async function remove(item: PublicScheduleItem) {
    setBusy(true);
    try {
      await logisticsApi.deleteSchedule(item.id);
      toast.success(t("scheduleItemDeleted"), { compactTitle: t("toastDeleteActivity") });
      setDeletingItem(null);
      load();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotDeleteScheduleItem")), t("toastDeleteActivity"));
    } finally {
      setBusy(false);
    }
  }

  async function bulkSchedule(publishAt: string | null) {
    if (selectedIds.size === 0) return;
    setBusy(true);
    try {
      await logisticsApi.setScheduleBulkPublishAt([...selectedIds], publishAt);
      toast.success(t("bulkScheduleSet"), { compactTitle: t("toastPublishSchedule") });
      load();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotUpdateVisibility")), t("toastPublishSchedule"));
    } finally {
      setBusy(false);
    }
  }

  const filters = useScheduleFilters({
    audiences: audienceFilter,
    kinds: kindFilter,
    everyone: everyoneFilter,
    onKindChange: setKindFilter,
    onAudienceChange: (selected, everyone) => {
      setAudienceFilter(selected);
      setEveryoneFilter(everyone);
    },
  });

  const sponsorshipFilter = {
    id: "sponsorship",
    label: t("scheduleSponsorshipFilter"),
    icon: HandshakeIcon,
    type: "multiple" as const,
    value: [...sponsorFilter],
    onChange: (values: string[]) =>
      setSponsorFilter(new Set(SPONSORSHIP_STATES.filter((state) => values.includes(state)))),
    options: SPONSORSHIP_STATES.map((state) => ({
      value: state,
      label: t(SPONSORSHIP_LABEL_KEYS[state]),
    })),
  };

  function openCreate() {
    setCalendarRange(null);
    setCreateOpen(true);
  }

  const allSelected = listed.length > 0 && listed.every((item) => selectedIds.has(item.id));

  return (
    <PageLayout width="workspace">
      <ScheduleHeader
        nav={nav}
        canEdit={canEdit}
        onCreate={openCreate}
        items={groups.flatMap((group) => group.items)}
        config={tableConfig}
      />

      <div className="space-y-4">
        <ListToolbar
          scope={
            <div className="flex min-w-0 items-center gap-2 sm:gap-4">
              {view === "calendar" && canEdit && (
                <ScheduleAddDay items={items ?? []} value={extraDay} onChange={setExtraDay} />
              )}
              <ScheduleViewSwitch view={view} onChange={chooseView} />
            </div>
          }
          search={{
            id: "schedule-search",
            label: t("searchSchedulePlaceholder"),
            value: query,
            onValueChange: setQuery,
          }}
          filters={[...filters, sponsorshipFilter]}
          scrollFilterChips
          selection={{
            count: canEdit ? selectedIds.size : 0,
            onClear: () => setSelectedIds(new Set()),
            actions: (
              <>
                <Button
                  variant="outline"
                  onClick={() => bulkVisibility("shown")}
                  disabled={busy}
                  loading={changing === "shown"}
                >
                  <EyeIcon aria-hidden="true" className="size-4" />
                  {t("scheduleShowItems")}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => bulkVisibility("hidden")}
                  disabled={busy}
                  loading={changing === "hidden"}
                >
                  <EyeSlashIcon aria-hidden="true" className="size-4" />
                  {t("scheduleHideItems")}
                </Button>
                <BulkSchedulePopover disabled={busy} onApply={bulkSchedule} />
              </>
            ),
          }}
          actions={
            view === "list" && (
              <ColumnConfigPopover config={tableConfig} onChange={setTableConfig} />
            )
          }
        />

        <div ref={sheetRef} className="space-y-4">
          {view === "calendar" && !error && items !== null && (
            <ScheduleCalendar
              items={listed}
              canEdit={canEdit}
              extraDay={extraDay}
              onCreate={(range) => {
                setCalendarRange(range);
                setCreateOpen(true);
              }}
              onEdit={(item) => {
                if (canEdit) setEditingItem(item);
              }}
              onUpdate={(item) => updateItem(item.id, item)}
            />
          )}
          <div
            ref={measureSheetTop}
            hidden={view === "calendar" && !error && items !== null}
            {...sheetFrame(visibleColumns, columnWidths, canEdit ? 64 : 0)}
          >
            {error ? (
              <LoadFailure title={t("couldNotLoadSchedule")} error={error} onRetry={() => load()} />
            ) : items !== null && groups.length === 0 ? (
              <EmptyState art="schedule" title={t("noScheduleItemsYet")} />
            ) : (
              <SortableArea onDragEnd={onRowDragEnd}>
                <Table aria-label={t("schedule")} className="table-fixed" style={{ minWidth }}>
                  <colgroup>
                    {canEdit && <col style={{ width: 64 }} />}
                    {visibleColumns.map((id) => (
                      <col key={id} style={{ width: columnWidths[id] }} />
                    ))}
                    {canEdit && <col style={{ width: 120 }} />}
                  </colgroup>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      {canEdit && (
                        <TableHead>
                          <Checkbox
                            checked={allSelected || (selectedIds.size > 0 && "indeterminate")}
                            aria-label={t("selectAllAria")}
                            onCheckedChange={(checked) =>
                              setSelectedIds(
                                checked === true ? new Set(listed.map((i) => i.id)) : new Set(),
                              )
                            }
                          />
                        </TableHead>
                      )}
                      {visibleColumns.map((id) => (
                        <ResizableHead
                          key={id}
                          id={id}
                          width={columnWidths[id]}
                          onResize={handleColumnResize}
                          onResizeEnd={handleColumnResizeEnd}
                        >
                          <ColumnLabel id={id} />
                        </ResizableHead>
                      ))}
                      {canEdit && (
                        <TableHead className="text-right">{t("actionsColumn")}</TableHead>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody data-rows="">
                    {items === null
                      ? Array.from({ length: 6 }, (_, i) => (
                          // biome-ignore lint/suspicious/noArrayIndexKey: skeleton placeholder rows.
                          <TableRow key={i} className="hover:bg-transparent">
                            {Array.from({ length: visibleColumns.length + 2 }, (_, j) => (
                              // biome-ignore lint/suspicious/noArrayIndexKey: skeleton placeholder cells.
                              <TableCell key={j}>
                                <SkeletonCell />
                              </TableCell>
                            ))}
                          </TableRow>
                        ))
                      : groups.map((group) => (
                          <Fragment key={group.date}>
                            <DayGroupHeaderRow
                              group={group}
                              colSpan={visibleColumns.length + 2}
                              droppable={canEdit}
                              collapsed={collapsedDays.has(group.date)}
                              onToggle={() =>
                                setCollapsedDays((prev) => {
                                  const next = new Set(prev);
                                  if (!next.delete(group.date)) next.add(group.date);
                                  return next;
                                })
                              }
                            />
                            {canEdit &&
                              !collapsedDays.has(group.date) &&
                              renderInsertSlot(group, 0)}
                            {(collapsedDays.has(group.date) ? [] : group.items).map(
                              (item, index) => (
                                <Fragment key={item.id}>
                                  <ActivityRow
                                    item={item}
                                    columns={visibleColumns}
                                    canEdit={canEdit}
                                    selected={selectedIds.has(item.id)}
                                    onToggleSelected={(checked) =>
                                      setSelectedIds((prev) => {
                                        const next = new Set(prev);
                                        if (checked) next.add(item.id);
                                        else next.delete(item.id);
                                        return next;
                                      })
                                    }
                                    onUpdate={(patch) => updateItem(item.id, patch)}
                                    onOpenEdit={() => setEditingItem(item)}
                                    onDuplicate={() => setDuplicatingItem(item)}
                                    onDelete={() => setDeletingItem(item)}
                                    dayKey={scheduleDayKey(item.startsAt)}
                                  />
                                  {canEdit && renderInsertSlot(group, index + 1)}
                                </Fragment>
                              ),
                            )}
                          </Fragment>
                        ))}
                    {canEdit && draftIsNewDay && draft && (
                      <Fragment key={draft.dayKey}>
                        <DayGroupHeaderRow
                          group={{
                            date: draft.dayKey,
                            label: scheduleDayLabel(draft.startsAt, language),
                            items: [],
                          }}
                          colSpan={visibleColumns.length + 2}
                          droppable={false}
                        />
                        <DraftActivityRow
                          colSpan={visibleColumns.length + 2}
                          draft={draft}
                          saving={busy}
                          onCancel={() => setDraft(null)}
                          onCreate={createDraft}
                        />
                      </Fragment>
                    )}
                    {canEdit && groups.length > 0 && (
                      <NewDayDropzoneRow
                        colSpan={visibleColumns.length + 2}
                        open={newDayOpen}
                        onOpen={() => {
                          setDraft(null);
                          setNewDayOpen(true);
                        }}
                        onCancel={() => setNewDayOpen(false)}
                        onPickDate={openDraftOnNewDay}
                      />
                    )}
                  </TableBody>
                </Table>
              </SortableArea>
            )}
          </div>
        </div>
      </div>

      {creating && (
        <ScheduleCreateModal
          key={createKey}
          open={createVisible}
          range={creating.range}
          onClose={() => {
            setCreateOpen(false);
            setCalendarRange(null);
          }}
          onCreated={load}
          offerTranslations={translations.offer}
        />
      )}

      <ScheduleItemEditors
        editingItem={editingItem}
        setEditingItem={setEditingItem}
        duplicatingItem={duplicatingItem}
        setDuplicatingItem={setDuplicatingItem}
        onSaved={load}
        offerTranslations={translations.offer}
      />
      {translations.panel}

      {deleted && (
        <AlertModal
          key={deleteKey}
          open={deleteOpen}
          onOpenChange={(open) => {
            if (!open) setDeletingItem(null);
          }}
          title={t("deleteScheduleItemConfirmTitle", {
            title: resolveScheduleText(deleted, language).title,
          })}
          description={t("deleteScheduleItemConfirmDesc")}
          cancelLabel={t("cancel")}
          confirmLabel={t("deleteAction")}
          destructive
          pending={busy}
          onConfirm={() => void remove(deleted)}
        />
      )}

      {moved && (
        <MoveToDateModal
          key={moveKey}
          open={moveOpen}
          item={moved}
          onOpenChange={(open) => {
            if (!open) setMoveToDateItem(null);
          }}
          onConfirm={async (targetDateIso) => {
            await moveItemToDate(moved, targetDateIso);
            setMoveToDateItem(null);
          }}
        />
      )}
    </PageLayout>
  );
}

/** New-date drops use the same date picker as schedule creation (H59). */
