"use client";

// One judging queue, as a page (H46). This is a record's own detail — the
// queue itself, its teams in call order, the rooms working it — so it is a
// route, not a dialog (DESIGN.md §5 "Is it a dialog at all?"): a live,
// scannable list that operators link to, keep open beside the judging panel,
// and come back to.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import type { Question } from "@hackos/shared/questions";
import { DotsSixVerticalIcon } from "@phosphor-icons/react/dist/csr/DotsSixVertical";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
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
import {
  JudgingPanelBuilder,
  normalizeQuestions,
  TryJudgingForm,
} from "@/components/common/questionnaire-builder";
import { QueueStatusBadge } from "@/components/common/queue-status-badge";
import { Spinner } from "@/components/common/spinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLiveReload } from "@/hooks/use-live-reload";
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
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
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
      setName(found?.displayName ?? detail.group.display_name);
      setCriteria(found?.criteria ?? []);
      if (found) {
        const rooms = await getAssignableRooms(found.enterpriseId);
        setAssignableRooms(rooms);
        setRoomIds(found.rooms.map((room) => room.id));
      }
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, [queueGroupId]);

  useEffect(() => {
    if (!Number.isFinite(queueGroupId)) {
      setStatus("error");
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
    return (
      <div className="flex items-center justify-center py-20">
        <Spinner className="size-6" />
      </div>
    );
  }

  if (status === "error" || !queue) {
    return (
      <div className="space-y-6">
        <BackLink href="/queue?tab=queues" label={t("judgingQueues")} />
        <EmptyState title={t("queueNotFound")} />
      </div>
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

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <PageSection prominent title={t("queueTeams")}>
          {queue.entries.length > 0 && (
            <div className="relative mb-2 w-full sm:w-72">
              <Label htmlFor="queue-team-search" className="sr-only">
                {t("searchQueueTeams")}
              </Label>
              <MagnifyingGlassIcon
                aria-hidden="true"
                className="text-muted-foreground pointer-events-none absolute inset-y-0 start-3 my-auto size-4"
              />
              <Input
                id="queue-team-search"
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t("searchQueueTeamsPlaceholder")}
                className="pe-10 ps-9"
              />
              {search && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="text-muted-foreground hover:text-foreground absolute end-1 top-1/2 -translate-y-1/2"
                  aria-label={t("clearSearch")}
                  onClick={() => setSearch("")}
                >
                  <XIcon aria-hidden="true" className="size-4" />
                </Button>
              )}
            </div>
          )}
          {queue.entries.length === 0 ? (
            <div className="py-5">
              <EmptyState title={t("queueEmpty")} />
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="space-y-3 py-5">
              <p className="text-muted-foreground text-sm">{t("noMatchingQueueTeams")}</p>
              <Button variant="outline" size="sm" onClick={() => setSearch("")}>
                {t("clearSearch")}
              </Button>
            </div>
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
                        size="sm"
                        disabled={!movable || busy}
                        aria-label={
                          displayPosition == null
                            ? t("moveTeamToPosition", { team: entry.repo_name })
                            : t("positionHash", { position: displayPosition })
                        }
                        onClick={() => {
                          setMovePositions((current) => ({
                            ...current,
                            [entry.id]: String(fallbackPosition),
                          }));
                          setEditingPosition(entry.id);
                        }}
                        className="text-foreground hover:bg-muted/60 w-10 shrink-0 px-1.5 text-sm font-semibold tabular-nums disabled:pointer-events-none disabled:opacity-100"
                      >
                        {displayPosition == null ? null : `#${displayPosition}`}
                      </Button>
                    )}
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/projects/${entry.repo_id}`}
                        className="truncate text-sm font-medium hover:underline"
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
                        size="sm"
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

        <div className="space-y-6">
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
                <li key={challenge.id} className="truncate py-3 text-sm">
                  {challenge.title}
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
                <p className="text-muted-foreground text-xs">{t("noRoomServingQueue")}</p>
              )}
            </div>
          </PageSection>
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
                  <li key={question.key} className="rounded-md border px-3 py-2 text-sm">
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
