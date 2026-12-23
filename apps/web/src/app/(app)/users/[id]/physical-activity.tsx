"use client";

// H25-H26

import { isMealActivityKind } from "@hackos/shared/activity-kinds";
import { type Column, DataTable } from "@/components/common/data-table";
import { LoadFailure } from "@/components/common/load-failure";
import { PageSection } from "@/components/common/page-section";
import { SkeletonRegion, SkeletonRows, SkeletonSection } from "@/components/common/skeletons";
import { useLocale } from "@/lib/i18n";
import { formatUserDate } from "./shared";
import { type ActivityPass, useActivityPasses } from "./use-activity-passes";

export function PhysicalActivity({
  userId,
  embedded = false,
}: {
  userId: number;
  embedded?: boolean;
}) {
  const { language, t } = useLocale();
  const { data, error, loading, reload } = useActivityPasses(userId);

  if (loading) {
    return (
      <SkeletonRegion>
        <SkeletonSection prominent>
          <SkeletonRows rows={4} compact />
        </SkeletonSection>
      </SkeletonRegion>
    );
  }
  if (!data) {
    return <LoadFailure title={t("couldNotLoadActivityTitle")} error={error} onRetry={reload} />;
  }

  const passColumns: Column<ActivityPass>[] = [
    {
      id: "activity",
      header: t("columnActivity"),
      cell: (p) => <span className="text-sm">{p.activityName}</span>,
    },
    {
      id: "type",
      header: t("colType"),
      cell: (p) => (
        <span className="text-muted-foreground text-sm">
          {isMealActivityKind(p.category) ? t("typeMeal") : t("typeWorkshop")}
        </span>
      ),
    },
    {
      id: "when",
      header: t("colWhen"),
      sortValue: (p) => p.loggedAt,
      cell: (p) => <span className="text-sm">{formatUserDate(p.loggedAt, language)}</span>,
    },
  ];

  const table = (
    <DataTable
      label={t("activityPasses")}
      columns={passColumns}
      data={data.passes}
      getRowId={(p) => String(p.id)}
      pageSize={10}
      empty={{ title: t("noPassesYet"), art: "ticket" }}
    />
  );

  if (embedded) return table;

  return (
    <PageSection prominent title={t("activityPasses")}>
      {table}
    </PageSection>
  );
}
