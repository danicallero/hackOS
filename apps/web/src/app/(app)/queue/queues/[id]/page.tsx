"use client";

// H46: a route, not a dialog: operators link to it and keep it open beside the judging panel.

import { closestCenter, DndContext, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { resolveMirroredText, resolveRoom } from "@hackos/shared/localized-text";
import type { Question } from "@hackos/shared/questions";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { BackLink } from "@/components/common/back-link";
import { DragHandle, SortableItem } from "@/components/common/drag-handle";
import { EmptyState } from "@/components/common/empty-state";
import { MultiSelect } from "@/components/common/multi-select";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageSection } from "@/components/common/page-section";
import { PageState } from "@/components/common/page-state";
import { QueueStatusBadge } from "@/components/common/queue-status-badge";
import { SearchField } from "@/components/common/search-field";
import { SkeletonRecord } from "@/components/common/skeletons";
import { useSortableSensors } from "@/components/common/use-sortable-sensors";
import {
  JudgingPanelBuilder,
  normalizeQuestions,
  TryJudgingForm,
} from "@/components/forms/questionnaire-builder";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLiveReload } from "@/hooks/use-live-reload";
import { isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { canAccessSponsorWorkspace, textForDisplay } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import {
  type AssignableRoom,
  getAssignableRooms,
  getQueueGroupQueue,
  listQueueGroups,
  moveQueueEntry,
  type QueueGroup,
  type QueueGroupQueue,
  setQueueGroupRooms,
  updateQueueGroup,
} from "@/lib/queue";
import { normalizeSearchText } from "@/lib/search-text";
import { useSessionContext } from "@/lib/session";
import { showErrorToast, toast } from "@/lib/toast";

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
  const [criteria, setCriteria] = useState<Question[]>([]);
  const [search, setSearch] = useState("");
  const [movePositions, setMovePositions] = useState<Record<number, string>>({});
  const [editingPosition, setEditingPosition] = useState<number | null>(null);
  const [droppedOrder, setDroppedOrder] = useState<number[] | null>(null);
  const sensors = useSortableSensors();
  const [loadError, setLoadError] = useState<unknown>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [name, setName] = useState("");
  const [doorBuffer, setDoorBuffer] = useState("");
  const [busy, setBusy] = useState(false);
  const [roomsBusy, setRoomsBusy] = useState(false);
  const [criteriaBusy, setCriteriaBusy] = useState(false);
  const [doorBufferBusy, setDoorBufferBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [detail, groups] = await Promise.all([
        getQueueGroupQueue(queueGroupId),
        listQueueGroups(),
      ]);
      setQueue(detail);
      const found = groups.find((group) => group.id === queueGroupId) ?? null;
      setMeta(found);
      setName(found?.displayName ?? detail.group.display_name);
      setDoorBuffer(found?.maxInWaitingArea == null ? "" : String(found.maxInWaitingArea));
      setCriteria(found?.criteria ?? []);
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
    [EVENTS.QUEUE_ENTRY_CHANGED, EVENTS.QUEUE_ROOM_CHANGED],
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
        art={failed ? "warning" : "lost"}
        title={t(failed ? "couldNotLoadQueueSetup" : "queueNotFound")}
        description={failed ? apiErrorText(loadError, t, t("couldNotLoadQueueSetup")) : undefined}
        back={{ href: "/queue?tab=queues", label: t("judgingQueues") }}
        error={loadError}
        onRetry={failed ? () => void load() : undefined}
      />
    );
  }

  const rename = async () => {
    setBusy(true);
    try {
      const updated = await updateQueueGroup(queueGroupId, { displayName: name.trim() });
      setMeta(updated);
      setName(updated.displayName);
      toast.success(t("queueRenamed"), { compactTitle: t("toastRenameQueue") });
    } catch (err) {
      showErrorToast(err, t("couldNotSaveQueue"), { compactTitle: t("toastRenameQueue") });
    } finally {
      setBusy(false);
    }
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
      const normalized = normalizeQuestions(criteria);
      const updated = await updateQueueGroup(queueGroupId, { criteria: normalized });
      setMeta(updated);
      setCriteria(updated.criteria ?? []);
      toast.success(t("queueCriteriaSaved"), { compactTitle: t("toastSaveCriteria") });
    } catch (err) {
      showErrorToast(err, t("couldNotSaveQueueCriteria"), { compactTitle: t("toastSaveCriteria") });
    } finally {
      setCriteriaBusy(false);
    }
  };

  const parsedDoorBuffer = doorBuffer.trim() === "" ? null : Number(doorBuffer);
  const doorBufferValid =
    parsedDoorBuffer === null || (Number.isSafeInteger(parsedDoorBuffer) && parsedDoorBuffer >= 1);
  const doorBufferChanged = meta !== null && parsedDoorBuffer !== meta.maxInWaitingArea;

  const saveDoorBuffer = async () => {
    if (!doorBufferValid || !doorBufferChanged) return;
    setDoorBufferBusy(true);
    try {
      const updated = await updateQueueGroup(queueGroupId, {
        maxInWaitingArea: parsedDoorBuffer,
      });
      setMeta(updated);
      setDoorBuffer(updated.maxInWaitingArea == null ? "" : String(updated.maxInWaitingArea));
      toast.success(t("queueWaitingRoomSaved"), {
        compactTitle: t("queueWaitingRoomTitle"),
      });
    } catch (err) {
      showErrorToast(err, t("couldNotSaveQueueWaitingRoom"), {
        compactTitle: t("queueWaitingRoomTitle"),
      });
    } finally {
      setDoorBufferBusy(false);
    }
  };

  const moveTeam = async (entryId: number, position: number) => {
    setEditingPosition(null);
    setMovePositions((current) => ({ ...current, [entryId]: String(position) }));
    setBusy(true);
    try {
      await moveQueueEntry(entryId, position);
      await load();
      toast.success(t("queueTeamMoved"), { compactTitle: t("toastQueueAction") });
    } catch (err) {
      showErrorToast(err, t("couldNotMoveQueueTeam"), { compactTitle: t("toastQueueAction") });
    } finally {
      setBusy(false);
    }
  };

  const sendTeamToEnd = async (entryId: number) => {
    setEditingPosition(null);
    setBusy(true);
    try {
      // The API clamps out-of-range ranks to the last position.
      await moveQueueEntry(entryId, 1_000_000_000);
      await load();
      toast.success(t("queueTeamSentToEnd"), { compactTitle: t("sendToEnd") });
    } catch (err) {
      showErrorToast(err, t("couldNotMoveQueueTeam"), { compactTitle: t("sendToEnd") });
    } finally {
      setBusy(false);
    }
  };

  const commitPosition = (entryId: number, fallbackPosition: number) => {
    const requested = movePositions[entryId] ?? String(fallbackPosition);
    const position = Number(requested);
    if (!Number.isInteger(position) || position < 1) return;
    void moveTeam(entryId, position);
  };

  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const ids = queue.entries.map((entry) => entry.id);
    const from = ids.indexOf(Number(active.id));
    const to = ids.indexOf(Number(over.id));
    if (from === -1 || to === -1) return;
    const order = arrayMove(queue.entries, from, to);
    // The API takes the final rank among waiting teams; called ones have none.
    const rank = order.slice(0, to).filter((entry) => entry.status === "waiting").length + 1;
    // The new order stays on screen while it saves; otherwise the row would jump back.
    setDroppedOrder(order.map((entry) => entry.id));
    await moveTeam(Number(active.id), rank);
    setDroppedOrder(null);
  };

  return (
    <PageLayout width="workspace">
      <PageHeader
        context={<BackLink href="/queue?tab=queues" label={t("judgingQueues")} />}
        title={queue.group.display_name}
        meta={queue.group.enterprise_name}
      />

      <div className="grid gap-(--page-section-gap) lg:grid-cols-[2fr_1fr]">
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
            <EmptyState art="people" title={t("queueEmpty")} />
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
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={(event) => void onDragEnd(event)}
            >
              <SortableContext
                items={filteredEntries.map((entry) => String(entry.id))}
                strategy={verticalListSortingStrategy}
              >
                <ol className="divide-border divide-y">
                  {filteredEntries.map((entry) => {
                    const movable = entry.status === "waiting" || entry.status === "called";
                    // A called team has no rank: keep the control editable without showing a made-up
                    // one.
                    const displayPosition = entry.position;
                    const fallbackPosition = displayPosition ?? 1;
                    const requestedPosition = movePositions[entry.id] ?? String(fallbackPosition);
                    const parsedPosition = Number(requestedPosition);
                    const canMove = Number.isInteger(parsedPosition) && parsedPosition > 0;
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
                              {editingPosition === entry.id ? (
                                <Input
                                  autoFocus
                                  type="number"
                                  min={1}
                                  inputMode="numeric"
                                  aria-label={t("moveTeamToPosition", { team: entry.repo_name })}
                                  value={requestedPosition}
                                  onChange={(event) =>
                                    setMovePositions((current) => ({
                                      ...current,
                                      [entry.id]: event.target.value,
                                    }))
                                  }
                                  onKeyDown={(event) => {
                                    if (event.key === "Enter") {
                                      event.preventDefault();
                                      if (canMove) commitPosition(entry.id, fallbackPosition);
                                    }
                                    if (event.key === "Escape") setEditingPosition(null);
                                  }}
                                  onBlur={() => setEditingPosition(null)}
                                  className="w-14 text-center tabular-nums"
                                />
                              ) : (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  disabled={!movable || busy}
                                  onClick={() => {
                                    setMovePositions((current) => ({
                                      ...current,
                                      [entry.id]: String(fallbackPosition),
                                    }));
                                    setEditingPosition(entry.id);
                                  }}
                                  className="text-foreground hover:bg-muted/60 w-10 shrink-0 px-1.5 text-sm font-semibold tabular-nums disabled:pointer-events-none disabled:opacity-100"
                                >
                                  {displayPosition == null ? (
                                    <span className="sr-only">
                                      {t("moveTeamToPosition", { team: entry.repo_name })}
                                    </span>
                                  ) : (
                                    <>
                                      <span className="sr-only">
                                        {t("positionHash", { position: displayPosition })}
                                      </span>
                                      <span aria-hidden="true">#{displayPosition}</span>
                                    </>
                                  )}
                                </Button>
                              )}
                              <div className="min-w-0 flex-1">
                                <Link
                                  href={`/projects/${entry.repo_id}`}
                                  className="block truncate type-label hover:underline"
                                >
                                  {entry.repo_name}
                                </Link>
                              </div>
                              {entry.room_name && (
                                <span className="text-muted-foreground shrink-0 text-xs">
                                  {resolveMirroredText(
                                    entry.room_name,
                                    entry.room_name_i18n,
                                    language,
                                  )}
                                </span>
                              )}
                              <QueueStatusBadge status={entry.status} />
                              {movable && (
                                <Button
                                  variant="ghost"
                                  disabled={busy}
                                  onClick={() => void sendTeamToEnd(entry.id)}
                                  loading={busy}
                                >
                                  {t("sendToEnd")}
                                </Button>
                              )}
                            </div>
                          )}
                        </SortableItem>
                      </li>
                    );
                  })}
                </ol>
              </SortableContext>
            </DndContext>
          )}
        </PageSection>

        <div className="space-y-(--page-section-gap)">
          <PageSection prominent title={t("queueName")}>
            <div className="space-y-2">
              <Label htmlFor="queue-name" className="sr-only">
                {t("queueName")}
              </Label>
              <Input id="queue-name" value={name} onChange={(e) => setName(e.target.value)} />
              <Button
                variant="outline"
                disabled={busy || !name.trim() || name.trim() === queue.group.display_name}
                onClick={() => void rename()}
                loading={busy}
              >
                {t("save")}
              </Button>
            </div>
          </PageSection>

          <PageSection prominent title={t("challengesInThisQueue")}>
            <ul className="divide-border divide-y">
              {queue.challenges.map((challenge) => (
                <li key={challenge.id} className="py-3 text-sm">
                  <Link
                    href={`/challenges/${challenge.id}`}
                    className="block truncate hover:text-foreground hover:underline"
                  >
                    {challenge.title}
                  </Link>
                </li>
              ))}
            </ul>
          </PageSection>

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
          {shared && meta && (
            <PageSection prominent title={t("queueWaitingRoomTitle")}>
              <div className="space-y-3">
                <p className="text-muted-foreground text-sm text-pretty">
                  {t("queueWaitingRoomDescription")}
                </p>
                <div className="space-y-2">
                  <Label htmlFor="queue-door-buffer">{t("queueWaitingRoomLimit")}</Label>
                  <Input
                    id="queue-door-buffer"
                    type="number"
                    min={1}
                    step={1}
                    inputMode="numeric"
                    value={doorBuffer}
                    onChange={(event) => setDoorBuffer(event.target.value)}
                    placeholder={t("queueWaitingRoomInherit")}
                    aria-invalid={!doorBufferValid}
                  />
                </div>
                <div className="flex justify-end">
                  <Button
                    variant="outline"
                    disabled={doorBufferBusy || !doorBufferValid || !doorBufferChanged}
                    onClick={() => void saveDoorBuffer()}
                    loading={doorBufferBusy}
                  >
                    {t("save")}
                  </Button>
                </div>
              </div>
            </PageSection>
          )}
        </div>
      </div>

      {shared && meta && (
        <PageSection
          prominent
          title={t("mergedJudgingForm")}
          action={<TryJudgingForm title={queue.group.display_name} questions={criteria} />}
        >
          {meta.evaluationStarted ? (
            <>
              <p className="pb-2 text-sm text-muted-foreground text-pretty">
                {t("queueCriteriaLocked")}
              </p>
              <ul className="space-y-2">
                {criteria.map((question) => (
                  <li key={question.key} className="rounded-control border px-3 py-2 text-sm">
                    {textForDisplay(question.label, language) || question.key}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <JudgingPanelBuilder
                value={criteria}
                onChange={setCriteria}
                disabled={criteriaBusy}
              />
              <div className="flex justify-end pt-4">
                <Button
                  onClick={() => void saveCriteria()}
                  disabled={criteriaBusy}
                  loading={criteriaBusy}
                >
                  {t("saveQueueCriteria")}
                </Button>
              </div>
            </>
          )}
        </PageSection>
      )}
    </PageLayout>
  );
}
