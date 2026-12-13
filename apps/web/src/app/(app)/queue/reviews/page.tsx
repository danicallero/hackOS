"use client";

// Reviews overview (H46 gap-fill): every evaluation across the event, filterable
// by room/challenge/status, with the judges involved and a sortable "nota".
// Access is scoped server-side — admins see everything, a sponsor rep only
// ever sees their own enterprise's challenges (see api reviews.ts).

import { DoorOpenIcon } from "@phosphor-icons/react/dist/csr/DoorOpen";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { SealCheckIcon } from "@phosphor-icons/react/dist/csr/SealCheck";
import { TrophyIcon } from "@phosphor-icons/react/dist/csr/Trophy";
import { useMemo, useState } from "react";
import { type Column, DataTable } from "@/components/common/data-table";
import { FilterMenu } from "@/components/common/filter-menu";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { ReviewStatusBadge } from "@/components/common/review-status-badge";
import { Button } from "@/components/ui/button";
import { useServerResource } from "@/hooks/use-server-resource";

import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import { loadAllPages } from "@/lib/load-all-pages";
import { toast } from "@/lib/toast";

interface ReviewRow {
  entryId: number;
  challengeId: number;
  challengeTitle: string;
  appliedChallenges: Array<{ id: number; title: string }>;
  repoId: number;
  repoName: string;
  roomId: number | null;
  roomName: string | null;
  status: "draft" | "submitted" | null;
  nota: number | null;
  judges: string[];
  updatedAt: string | null;
}

const ALL = "__all__";

function loadAllReviews(query: Record<string, string>, signal: AbortSignal) {
  return loadAllPages((page) =>
    api
      .get<{ reviews: ReviewRow[]; total: number }>("/api/queue/reviews", {
        query: { ...query, ...page },
        signal,
      })
      .then(({ reviews, total }) => ({ items: reviews, total })),
  );
}

export default function ReviewsOverviewPage() {
  const { t } = useLocale();
  const [roomFilter, setRoomFilter] = useState(ALL);
  const [challengeFilter, setChallengeFilter] = useState(ALL);
  const [statusFilter, setStatusFilter] = useState(ALL);

  const query: Record<string, string> = {};
  if (roomFilter !== ALL) query.roomId = roomFilter;
  if (challengeFilter !== ALL) query.challengeId = challengeFilter;
  if (statusFilter !== ALL) query.status = statusFilter;
  const list = useServerResource(["queue", "reviews", query], (signal) =>
    loadAllReviews(query, signal),
  );
  const reviews = list.data ?? [];
  const loadError = list.error ? apiErrorText(list.error, t, t("couldNotLoadReviews")) : null;

  // Filter options are derived from an unfiltered load's worth of rows the
  // caller can already see — no separate rooms/challenges fetch, and no risk
  // of listing a challenge/room this caller isn't scoped to.
  const unfiltered = useServerResource(["queue", "reviews", {}], (signal) =>
    loadAllReviews({}, signal),
  );
  const allRooms = useMemo(
    () =>
      Array.from(
        new Map(
          (unfiltered.data ?? [])
            .filter((r) => r.roomId != null && r.roomName != null)
            .map((r) => [
              r.roomId as number,
              { id: r.roomId as number, name: r.roomName as string },
            ]),
        ).values(),
      ),
    [unfiltered.data],
  );
  const allChallenges = useMemo(
    () =>
      Array.from(
        new Map(
          (unfiltered.data ?? [])
            .flatMap((r) => r.appliedChallenges)
            .map((challenge) => [challenge.id, challenge] as const),
        ).values(),
      ),
    [unfiltered.data],
  );

  const columns = useMemo<Column<ReviewRow>[]>(
    () => [
      {
        id: "challenge",
        header: t("queueName"),
        sortValue: (r) => r.challengeTitle.toLowerCase(),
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
        sortValue: (r) => r.roomName?.toLowerCase() ?? "",
        cell: (r) => r.roomName ?? <span className="text-muted-foreground text-sm">—</span>,
      },
      {
        id: "project",
        header: t("colProject"),
        sortValue: (r) => r.repoName.toLowerCase(),
        cell: (r) => r.repoName,
      },
      {
        id: "status",
        header: t("statusColumn"),
        sortValue: (r) => r.status ?? "",
        cell: (r) => <ReviewStatusBadge status={r.status} />,
      },
      {
        id: "nota",
        header: t("scoreColumn"),
        align: "right",
        sortValue: (r) => r.nota ?? -Infinity,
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

  const exportHref = useMemo(() => {
    const params = new URLSearchParams();
    if (roomFilter !== ALL) params.set("roomId", roomFilter);
    if (challengeFilter !== ALL) params.set("challengeId", challengeFilter);
    if (statusFilter !== ALL) params.set("status", statusFilter);
    const qs = params.toString();
    return `${API_URL}/api/queue/reviews/export.csv${qs ? `?${qs}` : ""}`;
  }, [roomFilter, challengeFilter, statusFilter]);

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

      <FilterMenu
        filters={[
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
              ...allChallenges.map((challenge) => ({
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
              ...allRooms.map((room) => ({ value: String(room.id), label: room.name })),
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
              { value: ALL, label: t("allStatuses") },
              { value: "submitted", label: t("challengeReviewSubmitted") },
              { value: "draft", label: t("challengeReviewDraft") },
              { value: "none", label: t("challengeReviewNotStarted") },
            ],
          },
        ]}
      />

      <DataTable
        columns={columns}
        data={reviews}
        getRowId={(r) => String(r.entryId)}
        getRowHref={(r) => `/queue/reviews/${r.entryId}`}
        loading={list.loading}
        error={loadError ? { message: loadError, onRetry: list.reload } : undefined}
        searchable={(r) =>
          `${r.challengeTitle} ${r.appliedChallenges.map((challenge) => challenge.title).join(" ")} ${r.repoName} ${r.roomName ?? ""}`
        }
        searchPlaceholder={t("searchReviewsPlaceholder")}
        pageSize={20}
        empty={{ title: t("noReviewsYet") }}
      />
    </PageLayout>
  );
}
