"use client";

import { resolveMirroredText } from "@hackos/shared/localized-text";
import Link from "next/link";
import { type Column, DataTable } from "@/components/common/data-table";
import { PageSection } from "@/components/common/page-section";
import { ReviewStatusBadge } from "@/components/common/review-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { useServerResource } from "@/hooks/use-server-resource";
import { useLocale } from "@/lib/i18n";
import { queueReviewsApi, type ReviewRow } from "@/lib/queue-reviews";
import { cn } from "@/lib/utils";

const PREVIEW_SIZE = 25;

/** H46 */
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
    <PageSection namedBy="view" title={t("navReviews")}>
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
      {(list.data?.reviews.length ?? 0) > 0 && (
        <Link
          href={`/projects?challenge=${challengeId}`}
          className={cn(buttonVariants({ variant: "outline" }), "mt-4")}
        >
          {t("openAllReviews")}
        </Link>
      )}
    </PageSection>
  );
}
