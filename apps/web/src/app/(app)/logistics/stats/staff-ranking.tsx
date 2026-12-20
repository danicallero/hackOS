"use client";

import { ArrowsClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowsClockwise";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { useCallback, useEffect, useState } from "react";
import { type Column, DataTable } from "@/components/common/data-table";
import { ListToolbar } from "@/components/common/list-toolbar";
import { PageSection } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { useListSearch } from "@/hooks/use-list-search";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type StaffScanRankingRow } from "@/lib/logistics";
import { matchesSearch } from "@/lib/search-text";
import { errorMessage } from "./model";

export function StaffRankingSection() {
  const { t } = useLocale();
  const search = useListSearch();
  const [rows, setRows] = useState<StaffScanRankingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { items } = await logisticsApi.staffScanRanking();
      setRows(items);
    } catch (err) {
      setError(errorMessage(err, t, t("couldNotLoadStatistics")));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const columns: Column<StaffScanRankingRow>[] = [
    {
      id: "name",
      header: t("columnStaffMember"),
      cell: (row) => [row.name, row.surname].filter(Boolean).join(" ") || t("unknownPerson"),
      sortValue: (row) => [row.name, row.surname].filter(Boolean).join(" "),
    },
    {
      id: "accreditation",
      header: t("columnAccreditations"),
      align: "right",
      cell: (row) => row.accreditationCount,
      sortValue: (row) => row.accreditationCount,
    },
    {
      id: "presence",
      header: t("columnDoorScans"),
      align: "right",
      cell: (row) => row.presenceCount,
      sortValue: (row) => row.presenceCount,
    },
    {
      id: "activity",
      header: t("columnActivityScans"),
      align: "right",
      cell: (row) => row.activityCount,
      sortValue: (row) => row.activityCount,
    },
    {
      id: "total",
      header: t("columnTotal"),
      align: "right",
      cell: (row) => row.total,
      sortValue: (row) => row.total,
    },
  ];

  return (
    <PageSection
      prominent
      title={t("staffScanRanking")}
      action={
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => void load()}
            disabled={loading}
            loading={loading}
          >
            <ArrowsClockwiseIcon className="size-4" aria-hidden="true" />
            {t("refresh")}
          </Button>
          <Button asChild variant="outline">
            <a href={`${API_URL}/api/exports/staff-scan-stats.csv`}>
              <DownloadSimpleIcon className="size-4" aria-hidden="true" />
              {t("exportStaffScanStats")}
            </a>
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <ListToolbar
          search={{
            label: t("searchStaffMember"),
            value: search.value,
            onValueChange: search.setValue,
          }}
        />
        <DataTable
          columns={columns}
          data={rows.filter((row) => matchesSearch(`${row.name} ${row.surname}`, search.query))}
          getRowId={(row) => String(row.staffId)}
          loading={loading}
          error={error ? { message: error, onRetry: load } : undefined}
          filteredEmpty={{ active: Boolean(search.query), onClear: () => search.setValue("") }}
          pageSize={10}
          empty={{ title: t("noStaffScansYet") }}
        />
      </div>
    </PageSection>
  );
}
