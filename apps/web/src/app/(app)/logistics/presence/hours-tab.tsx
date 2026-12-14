"use client";

import { useMemo, useState } from "react";
import { type Column, DataTable } from "@/components/common/data-table";
import { ListToolbar } from "@/components/common/list-toolbar";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLocale } from "@/lib/i18n";
import type { PresenceHours } from "@/lib/logistics";
import { normalizeSearchText } from "@/lib/search-text";

// H54: the CSV exports, with the same minimum, live in the page's Export panel.

const presenceHref = (row: PresenceHours) => `/users/${row.userId}?tab=presence`;

function PersonName({ row }: { row: PresenceHours }) {
  return (
    [row.name, row.surname].filter(Boolean).join(" ").trim() || (
      <span className="text-muted-foreground font-mono text-sm">#{row.userId}</span>
    )
  );
}

export function HoursTab({
  hours,
  loading,
  hoursError,
}: {
  hours: PresenceHours[];
  loading: boolean;
  hoursError?: { message: string; onRetry: () => void };
}) {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const [minHours, setMinHours] = useState("");
  const clearFilters = () => {
    setQuery("");
    setMinHours("");
  };

  const filtered = useMemo(() => {
    const min = Number(minHours) || 0;
    const search = normalizeSearchText(query.trim());
    return hours.filter(
      (row) =>
        row.hours >= min &&
        normalizeSearchText(`${row.userId} ${row.name ?? ""} ${row.surname ?? ""}`).includes(
          search,
        ),
    );
  }, [hours, minHours, query]);

  const columns: Column<PresenceHours>[] = [
    {
      id: "user",
      header: t("columnUser"),
      sortValue: (row) => `${row.surname ?? ""} ${row.name ?? ""}`.trim().toLowerCase(),
      className: "font-medium",
      cell: (row) => <PersonName row={row} />,
    },
    {
      id: "hours",
      header: t("columnHours"),
      align: "right",
      sortValue: (row) => row.hours,
      className: "tabular-nums",
      cell: (row) => row.hours.toFixed(2),
    },
  ];

  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm">{t("attendanceHoursDesc")}</p>
      <ListToolbar
        stackActionsWhenNarrow
        search={{ label: t("filterUsers"), value: query, onValueChange: setQuery }}
        actions={
          <div className="flex items-center gap-2">
            <Label htmlFor="min-hours" className="text-muted-foreground">
              {t("minHoursLabel")}
            </Label>
            <Input
              id="min-hours"
              type="number"
              min={0}
              step="0.5"
              className="w-20"
              value={minHours}
              onChange={(e) => setMinHours(e.target.value)}
              placeholder="0"
            />
          </div>
        }
      />
      <DataTable
        grid="attendance-hours"
        columns={columns}
        data={filtered}
        getRowId={(row) => String(row.userId)}
        getRowHref={presenceHref}
        getRowLabel={(row) => `${row.name ?? ""} ${row.surname ?? ""}`.trim() || String(row.userId)}
        renderMobileRow={(row) => (
          <MobileLinkRow title={<PersonName row={row} />} href={presenceHref(row)}>
            <span className="tabular-nums">
              {t("columnHours")}: {row.hours.toFixed(2)}
            </span>
          </MobileLinkRow>
        )}
        filteredEmpty={{ active: Boolean(minHours.trim() || query.trim()), onClear: clearFilters }}
        loading={loading}
        pageSize={10}
        error={hoursError}
        empty={{
          title: t("noPresenceYet"),
          description: t("noPresenceYetDesc"),
        }}
      />
    </div>
  );
}
