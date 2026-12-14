"use client";

import { type Column, DataTable } from "@/components/common/data-table";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { eventDateFormat } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { logisticsPersonHref, type PresenceRepair, personName } from "@/lib/logistics";

/** H24: two entries with no exit between them, to repair on the person's timeline. */
export function PresenceRepairs({
  repairs,
  loading,
  error,
}: {
  repairs: PresenceRepair[];
  loading: boolean;
  error?: { message: string; onRetry: () => void };
}) {
  const { language, t } = useLocale();
  const timeFmt = eventDateFormat(language, "dayMonthTime");
  if (!error && repairs.length === 0) return null;
  const format = (iso: string) => timeFmt.format(new Date(iso));

  const columns: Column<PresenceRepair>[] = [
    { id: "user", header: t("columnUser"), className: "font-medium", cell: personName },
    { id: "from", header: t("columnEntered"), cell: (row) => format(row.from) },
    { id: "to", header: t("columnEnteredAgain"), cell: (row) => format(row.to) },
  ];

  return (
    <section className="space-y-3">
      <h2 className="type-section-title">{t("presenceRepairsTitle")}</h2>
      <DataTable
        grid="presence-repairs"
        columns={columns}
        data={repairs}
        getRowId={(row) => String(row.secondLogId)}
        getRowHref={(row) => logisticsPersonHref(row.userId)}
        getRowLabel={personName}
        renderMobileRow={(row) => (
          <MobileLinkRow title={personName(row)} href={logisticsPersonHref(row.userId)}>
            <span className="tabular-nums">
              {format(row.from)}, {format(row.to)}
            </span>
          </MobileLinkRow>
        )}
        loading={loading}
        pageSize={10}
        error={error}
      />
    </section>
  );
}
