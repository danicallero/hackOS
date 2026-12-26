"use client";

import { resolveMirroredText, resolveRoom } from "@hackos/shared/localized-text";
import Link from "next/link";
import { type Column, DataTable } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { ReviewStatusBadge } from "@/components/common/review-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { useServerResource } from "@/hooks/use-server-resource";
import { useLocale } from "@/lib/i18n";
import { listQueueGroups } from "@/lib/queue";
import { queueReviewsApi, type ReviewRow } from "@/lib/queue-reviews";

/** H40, H46 */
export function ChallengeQueueSection({ challengeId }: { challengeId: number }) {
  const { t, language } = useLocale();
  const groups = useServerResource(["challenge", challengeId, "queue-groups"], () =>
    listQueueGroups(),
  );
  const queues = (groups.data ?? []).filter((group) =>
    group.challenges.some((challenge) => challenge.id === challengeId),
  );

  if (groups.error) {
    return (
      <LoadFailure
        title={t("couldNotLoadQueues")}
        error={groups.error}
        onRetry={() => groups.reload()}
      />
    );
  }
  if (groups.data && queues.length === 0) {
    return (
      <EmptyState
        art="list"
        title={t("challengeNoQueue")}
        description={t("challengeNoQueueDesc")}
      />
    );
  }
  return (
    <RowList>
      {queues.map((queue) => (
        <PageRow
          key={queue.id}
          href={`/queue/queues/${queue.id}`}
          title={queue.displayName}
          subtitle={queue.rooms.map((room) => resolveRoom(room, language).name).join(", ") || null}
          trailing={t("queueTeamsInQueue", { count: queue.teams })}
        />
      ))}
    </RowList>
  );
}

const PREVIEW_SIZE = 25;

export function ChallengeReviewsSection({ challengeId }: { challengeId: number }) {
  const { t, language } = useLocale();
  const list = useServerResource(["challenge", challengeId, "reviews"], (signal) =>
    queueReviewsApi.list(
      { challengeId: String(challengeId) },
      { limit: PREVIEW_SIZE, offset: 0 },
      signal,
    ),
  );
  const columns: Column<ReviewRow>[] = [
    { id: "project", header: t("colProject"), cell: (row) => row.repoName },
    {
      id: "room",
      header: t("colRoom"),
      cell: (row) => resolveMirroredText(row.roomName, row.roomNameI18n, language),
    },
    {
      id: "status",
      header: t("statusColumn"),
      cell: (row) => <ReviewStatusBadge status={row.status} score={row.nota} />,
    },
    {
      id: "nota",
      header: t("scoreColumn"),
      align: "right",
      cell: (row) =>
        row.nota != null && <span className="tabular-nums">{row.nota.toFixed(2)}</span>,
    },
  ];
  return (
    <PageSection
      namedBy="view"
      title={t("navReviews")}
      action={
        <Link
          href={`/projects?challenge=${challengeId}`}
          className={buttonVariants({ variant: "outline" })}
        >
          {t("openAllReviews")}
        </Link>
      }
    >
      <DataTable
        label={t("navReviews")}
        columns={columns}
        data={list.data?.reviews ?? []}
        getRowId={(row) => String(row.entryId)}
        getRowHref={(row) => `/queue/reviews/${row.entryId}`}
        loading={list.loading && list.data === null}
        error={
          list.error
            ? {
                title: t("couldNotLoadReviews"),
                cause: list.error,
                onRetry: list.reload,
              }
            : undefined
        }
        empty={{ title: t("noReviewsYet"), art: "favourite" }}
      />
    </PageSection>
  );
}
