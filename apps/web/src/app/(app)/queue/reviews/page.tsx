"use client";

// Reviews overview (H46 gap-fill): every evaluation across the event, filterable
// by queue/challenge/room/judge/status, with the judges involved and a sortable
// "nota". Filtering, search, sorting and paging happen in the API. Access is
// scoped server-side — admins see everything, a sponsor rep only ever sees
// their own enterprise's challenges (see api reviews.ts).

import { DoorOpenIcon } from "@phosphor-icons/react/dist/csr/DoorOpen";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { GavelIcon } from "@phosphor-icons/react/dist/csr/Gavel";
import { ListNumbersIcon } from "@phosphor-icons/react/dist/csr/ListNumbers";
import { SealCheckIcon } from "@phosphor-icons/react/dist/csr/SealCheck";
import { TrophyIcon } from "@phosphor-icons/react/dist/csr/Trophy";
import { useEffect, useMemo, useState } from "react";
import { type Column, DataTable, type SortKey } from "@/components/common/data-table";
import { ListToolbar } from "@/components/common/list-toolbar";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { ReviewStatusBadge } from "@/components/common/review-status-badge";
import { Button } from "@/components/ui/button";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import {
  queueReviewsApi,
  REVIEWS_PAGE_SIZE,
  type ReviewFilters,
  type ReviewRow,
} from "@/lib/queue-reviews";
import { toast } from "@/lib/toast";

const SEARCH_DEBOUNCE_MS = 300;

const ALL = "__all__";

export default function ReviewsOverviewPage() {
  const { t } = useLocale();
  const [queueFilter, setQueueFilter] = useState(ALL);
  const [roomFilter, setRoomFilter] = useState(ALL);
  const [challengeFilter, setChallengeFilter] = useState(ALL);
  const [judgeFilter, setJudgeFilter] = useState(ALL);
  const [statusFilter, setStatusFilter] = useState(ALL);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey[]>([]);
  const [offset, setOffset] = useState(0);
  const debouncedSearch = useDebouncedValue(search.trim(), SEARCH_DEBOUNCE_MS);

  const filters = useMemo<ReviewFilters>(() => {
    const chosen = (value: string) => (value === ALL ? undefined : value);
    return {
      queueGroupId: chosen(queueFilter),
      challengeId: chosen(challengeFilter),
      roomId: chosen(roomFilter),
      judgeId: chosen(judgeFilter),
      status: chosen(statusFilter),
      q: debouncedSearch,
      sort,
    };
  }, [queueFilter, challengeFilter, roomFilter, judgeFilter, statusFilter, debouncedSearch, sort]);

  const filtersKey = JSON.stringify(filters);
  const [trackedFilters, setTrackedFilters] = useState(filtersKey);
  if (trackedFilters !== filtersKey) {
    setTrackedFilters(filtersKey);
    setOffset(0);
  }

  const list = useServerResource(["queue", "reviews", filtersKey, offset], (signal) =>
    queueReviewsApi.list(filters, { limit: REVIEWS_PAGE_SIZE, offset }, signal),
  );
  const facets = useServerResource(["queue", "reviews", "facets"], (signal) =>
    queueReviewsApi.facets(signal),
  );
  const reviews = list.data?.reviews ?? [];
  const total = list.data?.total ?? 0;
  const counts = list.data?.counts;
  const loadError = list.error ? apiErrorText(list.error, t, t("couldNotLoadReviews")) : null;

  useEffect(() => {
    if (list.data && list.data.reviews.length === 0 && offset > 0 && list.data.total > 0) {
      setOffset(Math.floor((list.data.total - 1) / REVIEWS_PAGE_SIZE) * REVIEWS_PAGE_SIZE);
    }
  }, [list.data, offset]);

  const columns = useMemo<Column<ReviewRow>[]>(
    () => [
      {
        id: "challenge",
        header: t("queueName"),
        sortable: true,
        cell: (r) => (
          <div className="min-w-0">
            <p className="font-medium">{r.challengeTitle}</p>
            {r.appliedChallenges.length > 0 && (
              <p className="text-muted-foreground truncate text-xs">
                {r.appliedChallenges.map((challenge) => challenge.title).join(" · ")}
              </p>
            )}
          </div>
        ),
      },
      {
        id: "room",
        header: t("colRoom"),
        sortable: true,
        cell: (r) => r.roomName ?? <span className="text-muted-foreground text-sm">—</span>,
      },
      {
        id: "project",
        header: t("colProject"),
        sortable: true,
        cell: (r) => r.repoName,
      },
      {
        id: "status",
        header: t("statusColumn"),
        sortable: true,
        cell: (r) => <ReviewStatusBadge status={r.status} />,
      },
      {
        id: "nota",
        header: t("scoreColumn"),
        align: "right",
        sortable: true,
        cell: (r) => (r.nota !== null ? r.nota : <span className="text-muted-foreground">—</span>),
      },
      {
        id: "judges",
        header: t("colJudges"),
        cell: (r) =>
          r.judges.length === 0 ? (
            <span className="text-muted-foreground text-sm">—</span>
          ) : (
            <span className="text-sm">{r.judges.join(", ")}</span>
          ),
      },
    ],
    [t],
  );

  const exportHref = useMemo(() => queueReviewsApi.exportHref(filters), [filters]);

  const statusLabel = (label: string, count: number | undefined) =>
    count === undefined ? label : `${label} (${count})`;
  const filtersActive =
    [queueFilter, challengeFilter, roomFilter, judgeFilter, statusFilter].some(
      (value) => value !== ALL,
    ) || search.trim() !== "";
  const clearFilters = () => {
    setQueueFilter(ALL);
    setChallengeFilter(ALL);
    setRoomFilter(ALL);
    setJudgeFilter(ALL);
    setStatusFilter(ALL);
    setSearch("");
  };
  const rangeStart = total === 0 ? 0 : offset + 1;
  const rangeEnd = Math.min(offset + REVIEWS_PAGE_SIZE, total);

  return (
    <PageLayout>
      <PageHeader
        title={t("reviewsOverview")}
        description={t("reviewsOverviewDesc")}
        actions={
          <Button asChild variant="outline">
            <a
              href={exportHref}
              onClick={() =>
                toast.success(t("exportStarted"), { compactTitle: t("toastExportReviews") })
              }
            >
              <DownloadSimpleIcon className="size-4" />
              {t("exportCsv")}
            </a>
          </Button>
        }
      />

      <ListToolbar
        search={{
          id: "reviews-search",
          label: t("searchReviewsPlaceholder"),
          placeholder: t("searchReviewsPlaceholder"),
          value: search,
          onValueChange: setSearch,
        }}
        filters={[
          {
            id: "queue",
            label: t("colQueue"),
            icon: ListNumbersIcon,
            type: "single",
            value: queueFilter,
            resetValue: ALL,
            onChange: setQueueFilter,
            options: [
              { value: ALL, label: t("allQueues") },
              ...(facets.data?.queues ?? []).map((queue) => ({
                value: String(queue.id),
                label: queue.title,
              })),
            ],
          },
          {
            id: "challenge",
            label: t("colChallenge"),
            icon: TrophyIcon,
            type: "single",
            value: challengeFilter,
            resetValue: ALL,
            onChange: setChallengeFilter,
            options: [
              { value: ALL, label: t("allChallenges") },
              ...(facets.data?.challenges ?? []).map((challenge) => ({
                value: String(challenge.id),
                label: challenge.title,
              })),
            ],
          },
          {
            id: "room",
            label: t("colRoom"),
            icon: DoorOpenIcon,
            type: "single",
            value: roomFilter,
            resetValue: ALL,
            onChange: setRoomFilter,
            options: [
              { value: ALL, label: t("allRooms") },
              ...(facets.data?.rooms ?? []).map((room) => ({
                value: String(room.id),
                label: room.name,
              })),
            ],
          },
          {
            id: "judge",
            label: t("judge"),
            icon: GavelIcon,
            type: "single",
            value: judgeFilter,
            resetValue: ALL,
            onChange: setJudgeFilter,
            options: [
              { value: ALL, label: t("allJudges") },
              ...(facets.data?.judges ?? []).map((judge) => ({
                value: String(judge.id),
                label: judge.name,
              })),
            ],
          },
          {
            id: "status",
            label: t("statusColumn"),
            icon: SealCheckIcon,
            type: "single",
            value: statusFilter,
            resetValue: ALL,
            onChange: setStatusFilter,
            options: [
              {
                value: ALL,
                label: statusLabel(
                  t("allStatuses"),
                  counts && counts.submitted + counts.draft + counts.none,
                ),
              },
              {
                value: "submitted",
                label: statusLabel(t("challengeReviewSubmitted"), counts?.submitted),
              },
              { value: "draft", label: statusLabel(t("challengeReviewDraft"), counts?.draft) },
              {
                value: "none",
                label: statusLabel(t("challengeReviewNotStarted"), counts?.none),
              },
            ],
          },
        ]}
      />

      <DataTable
        columns={columns}
        data={reviews}
        getRowId={(r) => String(r.entryId)}
        getRowHref={(r) => `/queue/reviews/${r.entryId}`}
        sort={sort}
        onSortChange={setSort}
        loading={list.loading && list.data === null}
        error={loadError ? { message: loadError, onRetry: list.reload } : undefined}
        filteredEmpty={{ active: filtersActive, onClear: clearFilters }}
        empty={{ title: t("noReviewsYet") }}
      />
      {total > 0 && (
        <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-muted-foreground text-xs">
            {t("rangeOfTotal", { start: rangeStart, end: rangeEnd, total })}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={offset === 0}
              onClick={() => setOffset((o) => Math.max(0, o - REVIEWS_PAGE_SIZE))}
            >
              {t("previous")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={rangeEnd >= total}
              onClick={() => setOffset((o) => o + REVIEWS_PAGE_SIZE)}
            >
              {t("next")}
            </Button>
          </div>
        </div>
      )}
    </PageLayout>
  );
}
