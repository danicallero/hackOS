"use client";

// One judging queue, as a page (H46). This is a record's own detail — the
// queue itself, its teams in call order, the rooms working it — so it is a
// route, not a dialog (design-web.md "Is it a dialog at all?"): a live,
// scannable list that operators link to, keep open beside the judging panel,
// and come back to.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import type { Question } from "@hackos/shared/questions";
import { DotsSixVerticalIcon } from "@phosphor-icons/react/dist/csr/DotsSixVertical";
import Link from "next/link";
import { useParams } from "next/navigation";
import { type DragEvent, useCallback, useEffect, useMemo, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { BackLink } from "@/components/common/back-link";
import { EmptyState } from "@/components/common/empty-state";
import { MultiSelect } from "@/components/common/multi-select";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageSection } from "@/components/common/page-section";
import { PageState } from "@/components/common/page-state";
import {
  JudgingPanelBuilder,
  normalizeQuestions,
  TryJudgingForm,
} from "@/components/common/questionnaire-builder";
import { QueueStatusBadge } from "@/components/common/queue-status-badge";
import { SearchField } from "@/components/common/search-field";
import { SkeletonRecord } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLiveReload } from "@/hooks/use-live-reload";
import { isNotFoundError } from "@/lib/api";
import { canAccessSponsorWorkspace, textForDisplay } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import {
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
  const [assignableRooms, setAssignableRooms] = useState<
    Array<{ id: number; name: string; queueGroupId: number | null }>
  >([]);
  const [roomIds, setRoomIds] = useState<number[]>([]);
  const [criteria, setCriteria] = useState<Question[]>([]);
  const [search, setSearch] = useState("");
  const [movePositions, setMovePositions] = useState<Record<number, string>>({});
  const [editingPosition, setEditingPosition] = useState<number | null>(null);
  const [draggingEntryId, setDraggingEntryId] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<{ entryId: number; side: "before" | "after" } | null>(
    null,
  );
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
    () => {
      void load();
    },
    { enabled: Number.isFinite(queueGroupId) },
  );

  const filteredEntries = useMemo(
    () => filterQueueEntriesBySearch(queue?.entries ?? [], search),
    [queue?.entries, search],
  );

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
        back={{ href: "/queue?tab=queues", label: t("judgingQueues") }}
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
      // The API clamps out-of-range ranks to the queue's last position.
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

  const clearDrag = () => {
    setDraggingEntryId(null);
    setDragOver(null);
  };

  const dropEntry = (event: DragEvent<HTMLLIElement>, targetEntryId: number) => {
    event.preventDefault();
    const sourceEntryId = draggingEntryId ?? Number(event.dataTransfer.getData("text/plain"));
    const target = queue.entries.find((entry) => entry.id === targetEntryId);
    if (
      !Number.isFinite(sourceEntryId) ||
      sourceEntryId === targetEntryId ||
      !target ||
      (target.status !== "waiting" && target.status !== "called")
    ) {
      clearDrag();
      return;
    }

    // A called team has no waiting-line rank (it already entered the waiting
    // room) — dropping onto one means "send to the front of the waiting
    // line," matching the same `?? 1` default the position button below uses.
    const targetPosition = target.position ?? 1;
    const side =
      event.clientY >
      event.currentTarget.getBoundingClientRect().top + event.currentTarget.offsetHeight / 2
        ? "after"
        : "before";
    const position = targetPosition + (side === "after" ? 1 : 0);
    clearDrag();
    void moveTeam(sourceEntryId, position);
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
            <div className="py-5">
              <EmptyState art="list" title={t("queueEmpty")} />
            </div>
          ) : filteredEntries.length === 0 ? (
            <EmptyState
              art="filters"
              title={t("noResultsLabel")}
              action={
                <Button variant="outline" onClick={() => setSearch("")}>
                  {t("clearSearch")}
                </Button>
              }
            />
          ) : (
            <ol className="divide-border divide-y">
              {filteredEntries.map((entry) => {
                const movable = entry.status === "waiting" || entry.status === "called";
                // A called team has already entered the waiting room, so it
                // has no waiting-line position. Keep its position control
                // editable, but don't show a fabricated rank in the list.
                const displayPosition = entry.position;
                const fallbackPosition = displayPosition ?? 1;
                const requestedPosition = movePositions[entry.id] ?? String(fallbackPosition);
                const parsedPosition = Number(requestedPosition);
                const canMove = Number.isInteger(parsedPosition) && parsedPosition > 0;
                const isDropTarget = dragOver?.entryId === entry.id;
                return (
                  <li
                    key={entry.id}
                    className={`flex flex-wrap items-center gap-3 py-3 ${
                      isDropTarget
                        ? dragOver.side === "before"
                          ? "border-primary border-t-2"
                          : "border-primary border-b-2"
                        : ""
                    } ${draggingEntryId === entry.id ? "opacity-50" : ""}`}
                    onDragOver={(event) => {
                      if (!draggingEntryId || !movable || draggingEntryId === entry.id) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                      const rect = event.currentTarget.getBoundingClientRect();
                      setDragOver({
                        entryId: entry.id,
                        side: event.clientY > rect.top + rect.height / 2 ? "after" : "before",
                      });
                    }}
                    onDragLeave={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                        setDragOver(null);
                      }
                    }}
                    onDrop={(event) => dropEntry(event, entry.id)}
                  >
                    {movable && (
                      <span
                        role="img"
                        aria-label={t("dragTeamToReorder", { team: entry.repo_name })}
                        draggable
                        onDragStart={(event) => {
                          event.dataTransfer.effectAllowed = "move";
                          event.dataTransfer.setData("text/plain", String(entry.id));
                          setDraggingEntryId(entry.id);
                        }}
                        onDragEnd={clearDrag}
                        className="text-muted-foreground hover:text-foreground cursor-grab touch-none active:cursor-grabbing"
                      >
                        <DotsSixVerticalIcon className="size-4" aria-hidden="true" />
                      </span>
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
                        className="truncate type-label hover:underline"
                      >
                        {entry.repo_name}
                      </Link>
                    </div>
                    {entry.room_name && (
                      <span className="text-muted-foreground shrink-0 text-xs">
                        {entry.room_name}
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
                  </li>
                );
              })}
            </ol>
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
                  label: room.name,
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
