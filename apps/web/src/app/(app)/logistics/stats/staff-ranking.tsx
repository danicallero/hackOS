"use client";

import { useCallback, useEffect, useState } from "react";
import { type Column, DataTable } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { SearchField } from "@/components/common/search-field";
import { useListSearch } from "@/hooks/use-list-search";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type StaffScanRankingRow } from "@/lib/logistics";
import { matchesSearch } from "@/lib/search-text";
import { errorMessage } from "./model";

/** H27 */
export function StaffRanking() {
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
      width: "w-32",
      header: t("columnAccreditations"),
      align: "right",
      cell: (row) => row.accreditationCount,
      sortValue: (row) => row.accreditationCount,
    },
    {
      id: "presence",
      width: "w-32",
      header: t("columnDoorScans"),
      align: "right",
      cell: (row) => row.presenceCount,
      sortValue: (row) => row.presenceCount,
    },
    {
      id: "activity",
      width: "w-32",
      header: t("columnActivityScans"),
      align: "right",
      cell: (row) => row.activityCount,
      sortValue: (row) => row.activityCount,
    },
    {
      id: "total",
      width: "w-32",
      header: t("columnTotal"),
      align: "right",
      cell: (row) => row.total,
      sortValue: (row) => row.total,
    },
  ];

  if (!loading && !error && rows.length === 0)
    return <EmptyState inline art="scanQr" title={t("noStaffScansYet")} />;

  return (
    <div className="space-y-4">
      <SearchField
        label={t("searchStaffMember")}
        value={search.value}
        onValueChange={search.setValue}
        className="w-full sm:w-80"
      />
      <DataTable
        label={t("staff")}
        columns={columns}
        data={rows.filter((row) => matchesSearch(`${row.name} ${row.surname}`, search.query))}
        getRowId={(row) => String(row.staffId)}
        loading={loading}
        empty={{ title: t("noStaffScansYet"), art: "scanQr" }}
        error={
          error ? { title: t("couldNotLoadStatistics"), cause: error, onRetry: load } : undefined
        }
        filteredEmpty={{ active: Boolean(search.query), onClear: () => search.setValue("") }}
        pageSize={10}
      />
    </div>
  );
}
