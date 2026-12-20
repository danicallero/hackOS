"use client";

import Link from "next/link";
import { ContextualError } from "@/components/common/contextual-error";
import { type Column, DataTable } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { ReviewStatusBadge } from "@/components/common/review-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { listQueueGroups } from "@/lib/queue";
import { queueReviewsApi, type ReviewRow } from "@/lib/queue-reviews";
import { queueSummaryValues } from "@/lib/queue-summary";

/**
 * The challenge record gathers its queue and its reviews (object-first IA,
 * H40, H46): the queue's own record and the global Reviews list stay one
 * click away.
 */
export function ChallengeQueueSection({ challengeId }: { challengeId: number }) {
  const { t } = useLocale();
  const groups = useServerResource(["challenge", challengeId, "queue-groups"], () =>
    listQueueGroups(),
  );
  const queues = (groups.data ?? []).filter((group) =>
    group.challenges.some((challenge) => challenge.id === challengeId),
  );

  if (groups.error) {
    return (
      <ContextualError
        message={apiErrorText(groups.error, t, t("couldNotLoadQueues"))}
        onRetry={() => void groups.reload()}
      />
    );
  }
  if (groups.data && queues.length === 0) {
    return <EmptyState title={t("challengeNoQueue")} description={t("challengeNoQueueDesc")} />;
  }
  return (
    <PageSection title={t("challengeQueueTab")}>
      <RowList>
        {queues.map((queue) => (
          <PageRow
            key={queue.id}
            href={`/queue/queues/${queue.id}`}
            title={queue.displayName}
            subtitle={t(
              queue.challenges.length > 1 ? "queueSummary" : "queueSummaryWithoutChallenges",
              queueSummaryValues(t, {
                challenges: queue.challenges.length,
                rooms: queue.rooms.length,
                teams: queue.teams,
              }),
            )}
          />
        ))}
      </RowList>
    </PageSection>
  );
}
const PREVIEW_SIZE = 25;

export function ChallengeReviewsSection({ challengeId }: { challengeId: number }) {
  const { t } = useLocale();
  const list = useServerResource(["challenge", challengeId, "reviews"], (signal) =>
    queueReviewsApi.list(
      { challengeId: String(challengeId) },
      { limit: PREVIEW_SIZE, offset: 0 },
      signal,
    ),
  );
  const columns: Column<ReviewRow>[] = [
    { id: "project", header: t("colProject"), cell: (row) => row.repoName },
    { id: "room", header: t("colRoom"), cell: (row) => row.roomName ?? "" },
    {
      id: "status",
      header: t("statusColumn"),
      cell: (row) => <ReviewStatusBadge status={row.status} score={row.nota} />,
    },
    {
      id: "nota",
      header: t("scoreColumn"),
      align: "right",
      cell: (row) => (
        <span className="tabular-nums">{row.nota == null ? "" : row.nota.toFixed(2)}</span>
      ),
    },
  ];
  return (
    <PageSection
      title={t("navReviews")}
      action={
        <Link
          href={`/queue/reviews?challenge=${challengeId}`}
          className={buttonVariants({ variant: "outline" })}
        >
          {t("openAllReviews")}
        </Link>
      }
    >
      <DataTable
        columns={columns}
        data={list.data?.reviews ?? []}
        getRowId={(row) => String(row.entryId)}
        getRowHref={(row) => `/queue/reviews/${row.entryId}`}
        getRowLabel={(row) => row.repoName}
        loading={list.loading && list.data === null}
        error={
          list.error
            ? {
                message: apiErrorText(list.error, t, t("couldNotLoadReviews")),
                onRetry: list.reload,
              }
            : undefined
        }
        empty={{ title: t("noReviewsYet") }}
      />
    </PageSection>
  );
}
