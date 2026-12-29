"use client";

// H46: a route, not a dialog: operators link to it and keep it open beside the judging panel.

import type { DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { resolveMirroredText, resolveRoom } from "@hackos/shared/localized-text";
import { restMinutesLeft } from "@hackos/shared/queue-ladder";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AuditHistory } from "@/components/audit/audit-history";
import { AccessDenied } from "@/components/common/access-denied";
import { ActionGroup } from "@/components/common/action-group";
import { BackLink } from "@/components/common/back-link";
import { DragHandle, SortableItem } from "@/components/common/drag-handle";
import { EmptyState } from "@/components/common/empty-state";
import { MultiSelect } from "@/components/common/multi-select";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageSection } from "@/components/common/page-section";
import { PageState } from "@/components/common/page-state";
import { PropertyList, TextProperty } from "@/components/common/property-list";
import { QueueStatusBadge } from "@/components/common/queue-status-badge";
import { SearchField } from "@/components/common/search-field";
import { SkeletonRecord } from "@/components/common/skeletons";
import { SortableArea } from "@/components/common/sortable-area";
import { RowStatus } from "@/components/common/status-badge";
import { JudgingFormEditor } from "@/components/forms/judging-form-editor";
import { normalizeQuestions, TryJudgingForm } from "@/components/forms/questionnaire-builder";
import { QUEUE_PROPERTIES } from "@/components/queue/queue-times";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useNow } from "@/hooks/use-now";
import { isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { canAccessSponsorWorkspace } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import type { JudgingForm } from "@/lib/judging-form";
import {
  type AssignableRoom,
  getAssignableRooms,
  getQueueGroupQueue,
  listQueueGroups,
  minMovePosition,
  moveQueueEntry,
  type QueueGroup,
  type QueueGroupQueue,
  setQueueGroupRooms,
  setRoomWaitingQuota,
  updateQueueGroup,
} from "@/lib/queue";
import { normalizeSearchText } from "@/lib/search-text";
import { useSessionContext } from "@/lib/session";
import { showErrorToast, toast } from "@/lib/toast";
import { PositionEditor } from "./position-editor";
import { QueueChallenges, QueueTimes } from "./queue-times";
import { SharedWaitingCapacity, WaitingCapacity } from "./waiting-capacity";

/** The API lands anything past the end on the last place. */
const LAST_POSITION = 1_000_000_000;

export function filterQueueEntriesBySearch(
  entries: QueueGroupQueue["entries"],
  search: string,
): QueueGroupQueue["entries"] {
  const needle = normalizeSearchText(search);
  if (!needle) return entries;
  return entries.filter((entry) =>
    [entry.repo_name, entry.queue_name, String(entry.repo_id)].some((value) =>
      normalizeSearchText(value).includes(needle),
    ),
  );
}

export default function QueueDetailPage() {
  const { t, language } = useLocale();
  const params = useParams<{ id: string }>();
  const queueGroupId = Number(params.id);
  const { canAny, me } = useSessionContext();
  const canManage = canAccessSponsorWorkspace(
    canAny(CAPABILITIES.QUEUE_ADMIN, CAPABILITIES.SPONSORS_MANAGE),
    Boolean(me?.isSponsorRep),
  );

  const [queue, setQueue] = useState<QueueGroupQueue | null>(null);
  const [meta, setMeta] = useState<QueueGroup | null>(null);
  const [assignableRooms, setAssignableRooms] = useState<AssignableRoom[]>([]);
  const [roomIds, setRoomIds] = useState<number[]>([]);
  const [form, setForm] = useState<JudgingForm>({ questions: [], scoring: "each_judge" });
  const [search, setSearch] = useState("");
  const [droppedOrder, setDroppedOrder] = useState<number[] | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [busy, setBusy] = useState(false);
  const now = useNow(30_000);
  const [sendingToEnd, setSendingToEnd] = useState<number | null>(null);
  const [roomsBusy, setRoomsBusy] = useState(false);
  const [criteriaBusy, setCriteriaBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [detail, groups] = await Promise.all([
        getQueueGroupQueue(queueGroupId),
        listQueueGroups(),
      ]);
      setQueue(detail);
      const found = groups.find((group) => group.id === queueGroupId) ?? null;
      setMeta(found);
      setForm({
        questions: found?.criteria ?? [],
        scoring: found?.scoring ?? "each_judge",
      });
      if (found) {
        const rooms = await getAssignableRooms(found.enterpriseId);
        setAssignableRooms(rooms);
        setRoomIds(found.rooms.map((room) => room.id));
      }
      setStatus("ready");
    } catch (err) {
      setLoadError(err);
      setStatus(isNotFoundError(err) ? "missing" : "error");
    }
  }, [queueGroupId]);

  useEffect(() => {
    if (!Number.isFinite(queueGroupId)) {
      setStatus("missing");
      return;
    }
    void load();
  }, [load, queueGroupId]);

  useLiveReload(
    REALTIME_SCOPES.QUEUE,
    [EVENTS.QUEUE_ENTRY_CHANGED, EVENTS.QUEUE_ROOM_CHANGED, EVENTS.QUEUE_TEAM_CALLED],
    load,
    { enabled: Number.isFinite(queueGroupId) },
  );

  const filteredEntries = useMemo(() => {
    const entries = queue?.entries ?? [];
    const ordered = droppedOrder
      ? [...entries].sort((a, b) => droppedOrder.indexOf(a.id) - droppedOrder.indexOf(b.id))
      : entries;
    return filterQueueEntriesBySearch(ordered, search);
  }, [queue?.entries, search, droppedOrder]);

  if (!canManage) return <AccessDenied ask={t("roomAdminDeniedDesc")} />;

  if (status === "loading") {
    return <SkeletonRecord aside={false} />;
  }

  if (status !== "ready" || !queue) {
    const failed = status === "error";
    return (
      <PageState
        art={failed ? "unplugged" : "lost"}
        title={t(failed ? "couldNotLoadQueueSetup" : "queueNotFound")}
        description={failed ? apiErrorText(loadError, t, t("couldNotLoadQueueSetup")) : undefined}
        back={{ href: "/queue?tab=queues", label: t("queueTeamQueues") }}
        error={loadError}
        onRetry={failed ? () => load() : undefined}
      />
    );
  }

  const rename = async (displayName: string) => {
    const updated = await updateQueueGroup(queueGroupId, { displayName });
    setMeta(updated);
    setQueue(
      (current) =>
        current && {
          ...current,
          group: { ...current.group, display_name: updated.displayName },
        },
    );
  };

  const shared = Boolean(meta?.shared);

  const saveRooms = async (nextRoomIds: string[]) => {
    const next = nextRoomIds.map(Number);
    const previous = roomIds;
    setRoomIds(next);
    setRoomsBusy(true);
    try {
      const updated = await setQueueGroupRooms(queueGroupId, next);
      setMeta(updated);
      toast.success(t("queueRoomsSaved"), { compactTitle: t("toastAssignRooms") });
    } catch (err) {
      setRoomIds(previous);
      showErrorToast(err, t("couldNotSaveQueueRooms"), { compactTitle: t("toastAssignRooms") });
    } finally {
      setRoomsBusy(false);
    }
  };

  const saveCriteria = async () => {
    setCriteriaBusy(true);
    try {
      const updated = await updateQueueGroup(queueGroupId, {
        criteria: normalizeQuestions(form.questions),
        scoring: form.scoring,
      });
      setMeta(updated);
      setForm({ questions: updated.criteria ?? [], scoring: updated.scoring ?? "each_judge" });
      toast.success(t("queueCriteriaSaved"), { compactTitle: t("toastSaveCriteria") });
    } catch (err) {
      showErrorToast(err, t("couldNotSaveQueueCriteria"), { compactTitle: t("toastSaveCriteria") });
    } finally {
      setCriteriaBusy(false);
    }
  };

  const saveCapacity = async (maxInWaitingArea: number) => {
    setMeta(await updateQueueGroup(queueGroupId, { maxInWaitingArea }));
  };

  const saveRoomCapacity = async (roomId: number, maxInWaitingArea: number | null) => {
    await setRoomWaitingQuota(roomId, maxInWaitingArea);
    await load();
  };

  /** Throws, for the position editor, which shows the failure under itself. */
  const placeTeam = async (entryId: number, position: number) => {
    setBusy(true);
    try {
      await moveQueueEntry(entryId, position);
      await load();
      toast.success(t("queueTeamMoved"), { compactTitle: t("toastQueueAction") });
    } finally {
      setBusy(false);
    }
  };

  const moveTeam = async (entryId: number, position: number) => {
    try {
      await placeTeam(entryId, position);
    } catch (err) {
      showErrorToast(err, t("couldNotMoveQueueTeam"), { compactTitle: t("toastQueueAction") });
    }
  };

  const sendTeamToEnd = async (entryId: number) => {
    setBusy(true);
    setSendingToEnd(entryId);
    try {
      await moveQueueEntry(entryId, LAST_POSITION);
      await load();
      toast.success(t("queueTeamSentToEnd"), { compactTitle: t("sendToEnd") });
    } catch (err) {
      showErrorToast(err, t("couldNotMoveQueueTeam"), { compactTitle: t("sendToEnd") });
    } finally {
      setBusy(false);
      setSendingToEnd(null);
    }
  };

  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const ids = queue.entries.map((entry) => entry.id);
    const from = ids.indexOf(Number(active.id));
    const to = ids.indexOf(Number(over.id));
    if (from === -1 || to === -1) return;
    const order = arrayMove(queue.entries, from, to);
    // Dropped among the teams already in the room it goes first; after the judged ones, last.
    const position = queue.entries[to].position ?? (to < from ? 1 : LAST_POSITION);
    // The new order stays on screen while it saves; otherwise the row would jump back.
    setDroppedOrder(order.map((entry) => entry.id));
    await moveTeam(Number(active.id), position);
    setDroppedOrder(null);
  };

  return (
    <PageLayout width="workspace">
      <PageHeader
        context={<BackLink href="/queue?tab=queues" label={t("queueTeamQueues")} />}
        title={queue.group.display_name}
        meta={queue.group.enterprise_name}
      />

      <div className="grid gap-x-(--column-gap) gap-y-(--page-section-gap) lg:grid-cols-[2fr_1fr]">
        <PageSection prominent title={t("queueTeams")}>
          {queue.entries.length > 0 && (
            <SearchField
              id="queue-team-search"
              label={t("searchQueueTeams")}
              placeholder={t("searchQueueTeamsPlaceholder")}
              value={search}
              onValueChange={setSearch}
              className="mb-2 w-full sm:w-72"
            />
          )}
          {queue.entries.length === 0 ? (
            <EmptyState art="queue" title={t("queueEmpty")} />
          ) : filteredEntries.length === 0 ? (
            <EmptyState
              art="search"
              title={t("noResultsLabel")}
              action={
                <Button variant="outline" onClick={() => setSearch("")}>
                  {t("clearSearch")}
                </Button>
              }
            />
          ) : (
            <SortableArea onDragEnd={(event) => void onDragEnd(event)}>
              <SortableContext
                items={filteredEntries.map((entry) => String(entry.id))}
                strategy={verticalListSortingStrategy}
              >
                <ol className="divide-border divide-y">
                  {filteredEntries.map((entry) => {
                    const rest = restMinutesLeft(entry, now);
                    const movable = entry.status === "waiting" || entry.status === "called";
                    return (
                      <li key={entry.id}>
                        <SortableItem id={String(entry.id)} disabled={!movable || busy}>
                          {(drag) => (
                            <div className="flex flex-wrap items-center gap-3 py-3">
                              {movable && (
                                <DragHandle
                                  {...drag}
                                  disabled={busy}
                                  label={t("dragTeamToReorder", { team: entry.repo_name })}
                                />
                              )}
                              <PositionEditor
                                team={entry.repo_name}
                                position={entry.position}
                                minPosition={minMovePosition(entry, queue.firstWaitingPosition)}
                                movable={movable}
                                busy={busy}
                                onMove={(position) => placeTeam(entry.id, position)}
                              />
                              <div className="min-w-0 flex-1">
                                <Link
                                  href={`/projects/${entry.repo_id}`}
                                  className="block truncate type-label hover:underline"
                                >
                                  {entry.repo_name}
                                </Link>
                              </div>
                              {(entry.room_name || rest > 0) && (
                                <span className="shrink-0 type-meta">
                                  {entry.room_name
                                    ? resolveMirroredText(
                                        entry.room_name,
                                        entry.room_name_i18n,
                                        language,
                                      )
                                    : t("teamRestingMinutes", { count: rest })}
                                </span>
                              )}
                              <RowStatus className="max-sm:w-auto">
                                <QueueStatusBadge status={entry.status} />
                              </RowStatus>
                              <span className="flex shrink-0 justify-end empty:max-sm:hidden sm:w-36">
                                {" "}
                                {movable && (
                                  <Button
                                    variant="ghost"
                                    size="xs"
                                    disabled={busy}
                                    onClick={() => void sendTeamToEnd(entry.id)}
                                    loading={sendingToEnd === entry.id}
                                  >
                                    {t("sendToEnd")}
                                  </Button>
                                )}
                              </span>
                            </div>
                          )}
                        </SortableItem>
                      </li>
                    );
                  })}
                </ol>
              </SortableContext>
            </SortableArea>
          )}
        </PageSection>

        <div className="space-y-(--page-section-gap)">
          {meta && <QueueChallenges challenges={meta.challenges} shared={shared} onSaved={load} />}

          <PageSection prominent title={t("rooms")}>
            <div className="space-y-2">
              <Label htmlFor="queue-rooms" className="sr-only">
                {t("rooms")}
              </Label>
              <MultiSelect
                id="queue-rooms"
                value={roomIds.map(String)}
                options={assignableRooms.map((room) => ({
                  value: String(room.id),
                  label: resolveRoom(room, language).name,
                }))}
                onChange={(next) => void saveRooms(next)}
                placeholder={t("selectRoomsPlaceholder")}
                searchPlaceholder={t("searchRoomsPlaceholder")}
                emptyText={t("noAssignableRooms")}
                aria-label={t("rooms")}
                disabled={roomsBusy}
              />
              {roomIds.length === 0 && (
                <EmptyState art="list" inline title={t("noRoomServingQueue")} />
              )}
            </div>
          </PageSection>
          <PageSection prominent title={t("queueDetails")}>
            <PropertyList title={t("queueDetails")} fold={false} className={QUEUE_PROPERTIES}>
              <TextProperty
                label={t("name")}
                value={meta?.displayName ?? queue.group.display_name}
                required
                maxLength={120}
                onSave={rename}
              />
              {meta && <QueueTimes queue={meta} onSaved={load} />}
              {meta && <SharedWaitingCapacity queue={meta} onSave={saveCapacity} />}
            </PropertyList>
          </PageSection>
          {meta && (
            <WaitingCapacity queue={meta} onSave={saveCapacity} onSaveRoom={saveRoomCapacity} />
          )}
        </div>
      </div>

      {shared && meta && (
        <PageSection
          prominent
          title={t("mergedJudgingForm")}
          action={
            form.questions.length > 0 &&
            form.scoring !== "none" && (
              <TryJudgingForm title={queue.group.display_name} questions={form.questions} />
            )
          }
        >
          <JudgingFormEditor
            value={form}
            onChange={setForm}
            started={meta.evaluationStarted}
            disabled={criteriaBusy}
          />
          <ActionGroup className="pt-4">
            <Button
              onClick={() => void saveCriteria()}
              disabled={criteriaBusy}
              loading={criteriaBusy}
            >
              {t("saveQueueCriteria")}
            </Button>
          </ActionGroup>
        </PageSection>
      )}
      <AuditHistory kind="queue" id={queueGroupId} />
    </PageLayout>
  );
}
