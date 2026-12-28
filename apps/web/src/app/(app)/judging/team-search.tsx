"use client";

import { resolveMirroredText } from "@hackos/shared/localized-text";
import { restMinutesLeft } from "@hackos/shared/queue-ladder";
import { ArrowLineUpIcon } from "@phosphor-icons/react/dist/csr/ArrowLineUp";
import { DoorOpenIcon } from "@phosphor-icons/react/dist/csr/DoorOpen";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { EmptyLine } from "@/components/common/empty-state";
import { QueueStatusBadge } from "@/components/common/queue-status-badge";
import { ReviewStatusBadge } from "@/components/common/review-status-badge";
import { SearchField } from "@/components/common/search-field";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { useNow } from "@/hooks/use-now";
import { useLocale } from "@/lib/i18n";
import type { QueueSearchResult } from "@/lib/queue";
import { entryLabel } from "./helpers";

/** H37: every action moves the existing entry, never creating a second evaluation. */
export function TeamSearch({
  query,
  results,
  searching,
  trimmed,
  busy,
  isPaused,
  canOperate,
  canJudge,
  onQuery,
  onAddTop,
  onAddWaiting,
  onReEnter,
  roomOccupied,
  onBringIn,
  onCallBack,
  onOpenReview,
}: {
  query: string;
  results: QueueSearchResult[];
  searching: boolean;
  trimmed: string;
  busy: string | null;
  /** H35 */
  isPaused: boolean;
  canOperate: boolean;
  canJudge: boolean;
  onQuery: (value: string) => void;
  onAddTop: (entry: QueueSearchResult) => void;
  onAddWaiting: (entry: QueueSearchResult) => void;
  onReEnter: (entry: QueueSearchResult, position: "top" | "bottom") => void;
  /** H32: the presentation inside has to end first. */
  roomOccupied: boolean;
  onBringIn: (entry: QueueSearchResult) => void;
  onCallBack: (entry: QueueSearchResult) => void;
  onOpenReview: (entry: QueueSearchResult) => void;
}) {
  const { t, language } = useLocale();
  const now = useNow(30_000);
  const notice = (entry: QueueSearchResult) => {
    if (entry.blocked_by_room_name) {
      return t("teamBusyInOtherRoom", {
        room: resolveMirroredText(
          entry.blocked_by_room_name,
          entry.blocked_by_room_name_i18n,
          language,
        ),
      });
    }
    const rest = restMinutesLeft(entry, now);
    return rest > 0 ? t("teamRestingMinutes", { count: rest }) : null;
  };
  return (
    <div className="space-y-2">
      <SearchField
        id="judging-team-search"
        label={t("searchTeamsAria")}
        placeholder={t("judgingSearchPlaceholder")}
        value={query}
        onValueChange={onQuery}
      />
      {!trimmed ? null : searching && results.length === 0 ? (
        <SkeletonRegion>
          <SkeletonRows rows={2} meta />
        </SkeletonRegion>
      ) : results.length === 0 ? (
        <EmptyLine>{t("noResultsLabel")}</EmptyLine>
      ) : (
        <div className="border-b">
          <ul className="relative divide-border -mx-1 max-h-80 divide-y overflow-y-auto px-1">
            {results.map((entry) => (
              <li key={entry.id} className="py-3">
                <p className="truncate type-label">{entryLabel(entry, t)}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <QueueStatusBadge status={entry.status} />
                  {entry.has_review && (
                    <ReviewStatusBadge
                      status={entry.review_status === "submitted" ? "submitted" : "draft"}
                    />
                  )}
                </div>
                {notice(entry) ? (
                  <p className="text-warning mt-2 text-pretty text-xs" role="status">
                    {notice(entry)}
                  </p>
                ) : null}
                {entry.has_review && (
                  <Button
                    variant="outline"
                    className="mt-2 w-full"
                    disabled={busy != null || !canJudge}
                    onClick={() => onOpenReview(entry)}
                  >
                    {t("openExistingEvaluation")}
                  </Button>
                )}
                {entry.status === "completed" && (
                  <Button
                    variant="outline"
                    className="mt-2 w-full"
                    // H35
                    disabled={
                      busy != null ||
                      isPaused ||
                      (!canOperate && !canJudge) ||
                      Boolean(entry.blocked_by_room_name)
                    }
                    onClick={() => onCallBack(entry)}
                    loading={busy === `manual-${entry.id}`}
                  >
                    {t("callTeamBack")}
                  </Button>
                )}
                {["completed", "cancelled", "disqualified"].includes(entry.status) && (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Button
                      variant="outline"
                      disabled={busy != null || !canOperate || Boolean(entry.blocked_by_room_name)}
                      onClick={() => onReEnter(entry, "top")}
                      loading={busy === `re-enter-${entry.id}-top`}
                    >
                      {t("reenterTop")}
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy != null || !canOperate || Boolean(entry.blocked_by_room_name)}
                      onClick={() => onReEnter(entry, "bottom")}
                      loading={busy === `re-enter-${entry.id}-bottom`}
                    >
                      {t("reenterBottom")}
                    </Button>
                  </div>
                )}
                {["waiting", "called"].includes(entry.status) && (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Button
                      variant="outline"
                      disabled={
                        busy != null ||
                        (!canOperate && !canJudge) ||
                        Boolean(entry.blocked_by_room_name)
                      }
                      onClick={() => onAddTop(entry)}
                      loading={busy === `move-top-${entry.id}`}
                    >
                      <ArrowLineUpIcon aria-hidden="true" className="size-4" />
                      {t("queuePrioritize")}
                    </Button>
                    <Button
                      variant="outline"
                      disabled={
                        busy != null ||
                        (!canOperate && !canJudge) ||
                        Boolean(entry.blocked_by_room_name)
                      }
                      onClick={() => onAddWaiting(entry)}
                      loading={busy === `add-waiting-${entry.id}`}
                    >
                      <UsersIcon aria-hidden="true" className="size-4" />
                      {t("waitingRoomButton")}
                    </Button>
                    <Button
                      variant="outline"
                      className="col-span-2"
                      disabled={
                        busy != null ||
                        !canJudge ||
                        roomOccupied ||
                        Boolean(entry.blocked_by_room_name)
                      }
                      onClick={() => onBringIn(entry)}
                      loading={busy === `manual-${entry.id}`}
                    >
                      <DoorOpenIcon aria-hidden="true" className="size-4" />
                      {t("bringInDirectly")}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
