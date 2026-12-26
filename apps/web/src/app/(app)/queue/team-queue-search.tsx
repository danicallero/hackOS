"use client";

import { resolveMirroredText, resolveRoom } from "@hackos/shared/localized-text";
import {
  formatEtaLine,
  restMinutesLeft,
  type WaitClock,
  withReadAt,
} from "@hackos/shared/queue-ladder";
import { ArrowLineDownIcon } from "@phosphor-icons/react/dist/csr/ArrowLineDown";
import { ArrowLineUpIcon } from "@phosphor-icons/react/dist/csr/ArrowLineUp";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { ProhibitIcon } from "@phosphor-icons/react/dist/csr/Prohibit";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmptyLine, EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { PlainButton } from "@/components/common/plain-button";
import { SearchField } from "@/components/common/search-field";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { useManualCall } from "@/components/common/use-manual-call";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { Surface } from "@/components/ui/surface";
import { useWaitClock } from "@/hooks/use-wait-clock";
import { type Translate, useLocale } from "@/lib/i18n";
import {
  collapseRepoQueueMemberships,
  entryAction,
  getRepoChallenges,
  manualCallRoomIds,
  membershipBusyState,
  moveQueueEntryToPosition,
  type QueueEntry,
  type RepoChallenge,
  type RoomView,
} from "@/lib/queue";
import { normalizeSearchText } from "@/lib/search-text";
import { titleWhenCut } from "@/lib/title-when-cut";
import { showErrorToast, toast } from "@/lib/toast";

/** `readAt`: when the estimate arrived. */
type Membership = RepoChallenge & { readAt: number };
type TeamCandidate = { repoId: number; repoName: string };

export function filterTeamCandidates(candidates: TeamCandidate[], query: string): TeamCandidate[] {
  const needle = normalizeSearchText(query);
  if (!needle) return [];
  return candidates.filter((candidate) => normalizeSearchText(candidate.repoName).includes(needle));
}

function entriesForRoom(room: RoomView): QueueEntry[] {
  return [room.active, ...room.called, ...room.next].filter(
    (entry): entry is QueueEntry => entry !== null,
  );
}

function etaLabel(entry: Membership, at: WaitClock, t: Translate): string | null {
  if (entry.status !== "waiting") return null;
  const wait = { etaMinutes: entry.eta_minutes, readAt: entry.readAt };
  return formatEtaLine(wait, at, t) ?? t("queueTeamNoEstimate");
}

function queueStatusLabel(status: string, t: Translate): string {
  switch (status) {
    case "waiting":
      return t("queueStatusWaiting");
    case "called":
      return t("queueStatusCalled");
    case "in_room":
      return t("queueStatusInRoom");
    case "presenting":
      return t("queueStatusPresenting");
    case "completed":
      return t("queueStatusCompleted");
    case "disqualified":
      return t("queueStatusDisqualified");
    default:
      return status;
  }
}

export function TeamQueueSearch({
  rooms,
  canOperate,
  canAdmin,
  onChanged,
  onClose,
}: {
  rooms: RoomView[];
  canOperate: boolean;
  canAdmin: boolean;
  onChanged: () => void;
  onClose: () => void;
}) {
  const { t, language } = useLocale();
  const at = useWaitClock();
  const [query, setQuery] = useState("");
  const [selectedRepoId, setSelectedRepoId] = useState<number | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [loading, setLoading] = useState(false);
  const manualCall = useManualCall();
  const [busyEntryId, setBusyEntryId] = useState<number | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  // A late answer must not put one team's queues, and their actions, under another's name (H31).
  const shownRepoId = useRef(selectedRepoId);
  shownRepoId.current = selectedRepoId;

  const candidates = useMemo(() => {
    const byRepo = new Map<number, TeamCandidate>();
    for (const room of rooms) {
      for (const entry of entriesForRoom(room)) {
        if (!byRepo.has(entry.repo_id)) {
          byRepo.set(entry.repo_id, {
            repoId: entry.repo_id,
            repoName: entry.repo_name ?? t("repoNumber", { id: entry.repo_id }),
          });
        }
      }
    }
    return [...byRepo.values()].sort((a, b) => a.repoName.localeCompare(b.repoName));
  }, [rooms, t]);

  const matchingTeams = useMemo(() => filterTeamCandidates(candidates, query), [candidates, query]);

  const loadMemberships = useCallback(async (repoId: number) => {
    const stillShown = () => shownRepoId.current === repoId;
    if (!stillShown()) return;
    setLoading(true);
    setError(null);
    try {
      const entries = await getRepoChallenges(repoId);
      if (stillShown()) setMemberships(withReadAt(collapseRepoQueueMemberships(entries)));
    } catch (err) {
      if (!stillShown()) return;
      setMemberships([]);
      setError(err);
    } finally {
      if (stillShown()) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedRepoId === null) return;
    void loadMemberships(selectedRepoId);
  }, [loadMemberships, selectedRepoId]);

  const selectTeam = (candidate: TeamCandidate) => {
    setSelectedRepoId(candidate.repoId);
    setQuery(candidate.repoName);
  };

  const runAction = async (
    entry: RepoChallenge,
    action: "manual-call" | "move-top" | "move-end" | "disqualify",
    roomId?: number,
  ) => {
    if (busyEntryId !== null) return;
    setRunning(action);
    if (action === "disqualify" && !canAdmin) return;
    if (action !== "disqualify" && !canOperate) return;

    setBusyEntryId(entry.entry_id);
    try {
      if (action === "manual-call") {
        if (roomId == null) return;
        const called = await manualCall.call({
          entryId: entry.entry_id,
          team: selectedTeam?.repoName ?? t("repoNumber", { id: entry.repo_id }),
          targetStatus: "called",
          roomId,
          reason: "Queue operations: manually added to waiting room",
        });
        if (!called) return;
        toast.success(t("teamAddedWaiting"), { compactTitle: t("toastCallTeam") });
      } else if (action === "move-top") {
        await entryAction(entry.entry_id, "move-top", {
          reason: "Queue operations: moved team to top from team search",
        });
        toast.success(t("teamMovedTop"), { compactTitle: t("toastPrioritizeTeam") });
      } else if (action === "move-end") {
        if (entry.status === "waiting") {
          await moveQueueEntryToPosition(
            entry.entry_id,
            999_999,
            "Queue operations: moved team to end from team search",
          );
        } else {
          await entryAction(entry.entry_id, "requeue", {
            position: "bottom",
            reason: "Queue operations: moved team to end from team search",
          });
        }
        toast.success(t("teamRequeued"), { compactTitle: t("toastRequeueTeam") });
      } else {
        await entryAction(entry.entry_id, "disqualify", {
          reason: "Queue operations: disqualified from team search",
        });
        toast.success(t("queueTeamDisqualified"), { compactTitle: t("toastDisqualifyTeam") });
      }
      await loadMemberships(entry.repo_id);
      onChanged();
    } catch (err) {
      showErrorToast(
        err,
        action === "disqualify" ? t("queueTeamDisqualifyFailed") : t("queueTeamMoveFailed"),
        {
          compactTitle: t(
            action === "disqualify"
              ? "toastDisqualifyTeam"
              : action === "manual-call"
                ? "toastCallTeam"
                : action === "move-top"
                  ? "toastPrioritizeTeam"
                  : "toastRequeueTeam",
          ),
        },
      );
    } finally {
      setBusyEntryId(null);
    }
  };

  const selectedTeam =
    selectedRepoId === null
      ? null
      : (candidates.find((candidate) => candidate.repoId === selectedRepoId) ?? null);

  return (
    <Surface className="space-y-4" aria-label={t("queueTeamSearch")}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="type-subheading">{t("queueTeamSearch")}</h2>
        <IconButton variant="ghost" label={t("queueCloseSearch")} onClick={onClose}>
          <XIcon aria-hidden="true" />
        </IconButton>
      </div>

      <SearchField
        id="queue-team-search-input"
        autoFocus
        label={t("queueTeamSearch")}
        placeholder={t("queueTeamSearchPlaceholder")}
        value={query}
        onValueChange={(value) => {
          setQuery(value);
          setSelectedRepoId(null);
          setMemberships([]);
          setError(null);
        }}
      />

      {selectedTeam === null && query.trim() && (
        <div className="space-y-1" aria-live="polite">
          {matchingTeams.length > 0 ? (
            matchingTeams.slice(0, 8).map((candidate) => (
              <PlainButton
                key={candidate.repoId}
                type="button"
                className="button-interaction flex w-full min-w-0 items-center rounded-control px-3 py-2 text-left text-sm"
                onClick={() => selectTeam(candidate)}
              >
                <span className="min-w-0 truncate" {...titleWhenCut(candidate.repoName)}>
                  {candidate.repoName}
                </span>
              </PlainButton>
            ))
          ) : (
            <EmptyLine>{t("queueTeamSearchNoMatches")}</EmptyLine>
          )}
        </div>
      )}

      {selectedTeam && (
        <div className="space-y-3" aria-live="polite">
          <div className="flex items-baseline justify-between gap-3">
            <h3
              className="type-subheading min-w-0 truncate"
              {...titleWhenCut(selectedTeam.repoName)}
            >
              {selectedTeam.repoName}
            </h3>
            {!loading && <span className="type-meta">{t("queueTeamQueues")}</span>}
          </div>
          {loading ? (
            <SkeletonRegion>
              <SkeletonRows rows={2} meta />
            </SkeletonRegion>
          ) : error ? (
            <LoadFailure
              title={t("queueTeamSearchFailed")}
              error={error}
              onRetry={() => loadMemberships(selectedTeam.repoId)}
            />
          ) : memberships.length === 0 ? (
            <EmptyState art="list" inline title={t("queueTeamNoQueues")} />
          ) : (
            <div className="divide-border divide-y border-y">
              {memberships.map((entry) => {
                const eta = etaLabel(entry, at, t);
                // #931, H30: occupancy includes shared members.
                const { blocksMove, evaluating } = membershipBusyState(entry);
                const rest = restMinutesLeft(entry, at.now);
                return (
                  <div
                    key={entry.entry_id}
                    className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1 sm:min-w-56">
                      <p
                        className="min-w-0 truncate type-label"
                        {...titleWhenCut(entry.queue_name ?? entry.title)}
                      >
                        {entry.queue_name ?? entry.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 type-meta">
                        {entry.position != null && (
                          <span>{t("queueTeamPosition", { position: entry.position })}</span>
                        )}
                        {eta && <span>{eta}</span>}
                        <span>{queueStatusLabel(entry.status, t)}</span>
                        {!entry.eligible && (
                          <StatusBadge tone="warning" className="text-xs">
                            {t("projectIneligible")}
                          </StatusBadge>
                        )}
                        {entry.busy_room_name && (
                          <StatusBadge
                            tone="warning"
                            icon={<WarningIcon aria-hidden="true" />}
                            className="text-xs"
                          >
                            {t(evaluating ? "queueBusyEvaluatingIn" : "queueBusyWaitingAt", {
                              room: resolveMirroredText(
                                entry.busy_room_name,
                                entry.busy_room_name_i18n,
                                language,
                              ),
                            })}
                          </StatusBadge>
                        )}
                        {!entry.busy_room_name && rest > 0 && (
                          <StatusBadge
                            tone="warning"
                            icon={<WarningIcon aria-hidden="true" />}
                            className="text-xs"
                          >
                            {t("teamRestingMinutes", { count: rest })}
                          </StatusBadge>
                        )}
                      </div>
                    </div>
                    <TeamQueueActions
                      entry={entry}
                      canOperate={canOperate}
                      canAdmin={canAdmin}
                      beingEvaluatedInAnotherRoom={blocksMove}
                      busy={busyEntryId === entry.entry_id}
                      running={running}
                      onAction={(action, roomId) => void runAction(entry, action, roomId)}
                      t={t}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      {manualCall.question}
    </Surface>
  );
}

function TeamQueueActions({
  entry,
  canOperate,
  canAdmin,
  beingEvaluatedInAnotherRoom,
  busy,
  running,
  onAction,
  t,
}: {
  entry: RepoChallenge;
  canOperate: boolean;
  canAdmin: boolean;
  beingEvaluatedInAnotherRoom: boolean;
  busy: boolean;
  running: string | null;
  onAction: (
    action: "manual-call" | "move-top" | "move-end" | "disqualify",
    roomId?: number,
  ) => void;
  t: Translate;
}) {
  const { language } = useLocale();
  const showMove =
    canOperate && entry.position != null && ["waiting", "called"].includes(entry.status);
  const canMove = showMove && !beingEvaluatedInAnotherRoom;
  const callableRoomIds = manualCallRoomIds(entry);
  const showManualCall = canOperate && callableRoomIds != null;
  const canManualCall = showManualCall && callableRoomIds.size > 0;
  const canDisqualify = canAdmin && !["completed", "disqualified"].includes(entry.status);
  const blocked = (showMove && !canMove) || (showManualCall && !canManualCall);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-(--space-related) sm:justify-end">
      {showManualCall && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" disabled={busy || !canManualCall}>
              <UsersIcon aria-hidden="true" className="size-3.5" />
              {t("queueManualAdd")}
              <CaretDownIcon className="size-3.5" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {entry.judging_rooms
              .map((room) => resolveRoom(room, language))
              .map((room) => (
                <DropdownMenuItem
                  key={room.id}
                  disabled={!callableRoomIds?.has(room.id)}
                  onSelect={() => onAction("manual-call", room.id)}
                >
                  <UsersIcon aria-hidden="true" className="size-4" />
                  {room.name}
                </DropdownMenuItem>
              ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {showMove && (
        <>
          <Button
            variant="ghost"
            disabled={busy || !canMove}
            onClick={() => onAction("move-top")}
            loading={busy && running === "move-top"}
          >
            <ArrowLineUpIcon aria-hidden="true" className="size-3.5" />
            {t("queuePrioritize")}
          </Button>
          <Button
            variant="ghost"
            disabled={busy || !canMove}
            onClick={() => onAction("move-end")}
            loading={busy && running === "move-end"}
          >
            <ArrowLineDownIcon aria-hidden="true" className="size-3.5" />
            {t("queueMoveToEnd")}
          </Button>
        </>
      )}
      {canDisqualify && (
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => onAction("disqualify")}
          loading={busy && running === "disqualify"}
        >
          <ProhibitIcon aria-hidden="true" className="size-3.5" />
          {t("queueDisqualify")}
        </Button>
      )}
      {blocked && (
        <p className="basis-full type-meta text-pretty sm:text-right">
          {t("queueActionBlockedBusy")}
        </p>
      )}
    </div>
  );
}
