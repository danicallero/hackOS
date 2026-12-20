"use client";

import { type Column, DataTable } from "@/components/common/data-table";
import { ListToolbar } from "@/components/common/list-toolbar";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { useListSearch } from "@/hooks/use-list-search";
import { eventDateFormat } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { type OpenPresenceSession, personAttendanceHref } from "@/lib/logistics";
import { matchesSearch } from "@/lib/search-text";
import { hoursSince } from "./shared";

const sessionName = (row: OpenPresenceSession) =>
  [row.name, row.surname].filter(Boolean).join(" ").trim() || `#${row.userId}`;

/** H24: who is inside with nothing to fix. */
export function OpenSessions({
  sessions,
  loading,
  sessionsError,
}: {
  sessions: OpenPresenceSession[];
  loading: boolean;
  sessionsError?: { message: string; onRetry: () => void };
}) {
  const { language, t } = useLocale();
  const timeFmt = eventDateFormat(language, "dayMonthTime");
  const search = useListSearch();
  const href = (row: OpenPresenceSession) =>
    row.userId == null ? null : personAttendanceHref(row.userId);
  const lastSignal = (row: OpenPresenceSession) =>
    `${timeFmt.format(new Date(row.lastSignal))} (${hoursSince(row.lastSignal, t)})`;
  const columns: Column<OpenPresenceSession>[] = [
    {
      id: "user",
      header: t("columnUser"),
      sortValue: (row) => `${row.surname ?? ""} ${row.name ?? ""}`.trim().toLowerCase(),
      className: "font-medium",
      cell: sessionName,
    },
    {
      id: "since",
      header: t("columnEntered"),
      sortValue: (row) => row.since,
      className: "tabular-nums",
      cell: (row) => timeFmt.format(new Date(row.since)),
    },
    {
      id: "lastSignal",
      header: t("columnLastSignal"),
      sortValue: (row) => row.lastSignal,
      className: "tabular-nums",
      cell: lastSignal,
    },
  ];

  return (
    <section className="space-y-3">
      <h2 className="type-section-title">{t("openSessions")}</h2>
      <ListToolbar
        search={{ label: t("filterUsers"), value: search.value, onValueChange: search.setValue }}
      />
      <DataTable
        grid="open-session"
        columns={columns}
        data={sessions.filter((row) =>
          matchesSearch(`${row.userId ?? ""} ${row.name ?? ""} ${row.surname ?? ""}`, search.query),
        )}
        getRowId={(row) => `user:${row.userId}`}
        getRowHref={href}
        getRowLabel={sessionName}
        renderMobileRow={(row) => (
          <MobileLinkRow title={sessionName(row)} href={href(row) ?? ""}>
            <span className="tabular-nums">{lastSignal(row)}</span>
          </MobileLinkRow>
        )}
        loading={loading}
        filteredEmpty={{ active: Boolean(search.query), onClear: () => search.setValue("") }}
        pageSize={10}
        error={sessionsError}
        empty={{ title: t("noOpenSessions") }}
      />
    </section>
  );
}
