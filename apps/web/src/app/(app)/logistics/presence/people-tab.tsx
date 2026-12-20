"use client";

import { useState } from "react";
import { type Column, DataTable } from "@/components/common/data-table";
import { ListToolbar } from "@/components/common/list-toolbar";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { RangePager } from "@/components/common/range-pager";
import { StatusBadge } from "@/components/common/status-badge";
import { UserAvatar } from "@/components/common/user-avatar";
import { errorMessage } from "@/components/logistics/ui";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { useServerResource } from "@/hooks/use-server-resource";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type PersonDirectoryEntry, personAttendanceHref } from "@/lib/logistics";

// H22/H24: the roster is the way into one person's badge and presence corrections.

const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 300;

export function PeopleTab() {
  const { t } = useLocale();
  const [search, setSearch] = usePersistedState("logistics-people:q", "");
  const [offset, setOffset] = usePersistedState("logistics-people:offset", 0);
  const query = useDebouncedValue(search.trim(), SEARCH_DEBOUNCE_MS);
  const [trackedQuery, setTrackedQuery] = useState(query);
  if (trackedQuery !== query) {
    setTrackedQuery(query);
    setOffset(0);
  }

  const {
    data: page,
    error,
    loading,
    reload,
  } = useServerResource(["logistics", "people", query, offset], () =>
    logisticsApi.listPeople({ q: query || undefined, limit: PAGE_SIZE, offset }),
  );
  const people = page?.items ?? [];
  const total = page?.total ?? people.length;

  const fullName = (row: PersonDirectoryEntry) =>
    [row.name, row.surname].filter(Boolean).join(" ").trim() || `#${row.userId}`;
  const href = (row: PersonDirectoryEntry) => personAttendanceHref(row.userId);
  const state = (row: PersonDirectoryEntry) => (
    <span className="flex flex-wrap gap-x-4 gap-y-1.5">
      {/* Outside without event access says the same thing twice: the access state wins. */}
      {(row.present || row.eventAccess) && (
        <StatusBadge tone={row.present ? "success" : "neutral"}>
          {row.present ? t("presenceInside") : t("presenceOutside")}
        </StatusBadge>
      )}
      {!row.eventAccess && <StatusBadge tone="danger">{t("noEventAccessStatus")}</StatusBadge>}
    </span>
  );
  const badge = (row: PersonDirectoryEntry) =>
    row.badgeId ? (
      <span className="font-mono text-sm">{row.badgeId}</span>
    ) : (
      <span className="text-muted-foreground">{t("noBadge")}</span>
    );

  const columns: Column<PersonDirectoryEntry>[] = [
    {
      id: "user",
      header: t("columnUser"),
      cell: (row) => (
        <span className="flex min-w-0 items-center gap-3">
          <UserAvatar name={fullName(row)} userId={row.userId} image={null} decorative />
          <span className="min-w-0">
            <span className="block truncate font-medium">{fullName(row)}</span>
            {row.email && (
              <span className="text-muted-foreground block truncate text-xs">{row.email}</span>
            )}
          </span>
        </span>
      ),
    },
    { id: "role", header: t("columnRole"), cell: (row) => row.role ?? "—" },
    { id: "badge", header: t("badge"), cell: badge },
    { id: "status", header: t("statusColumn"), cell: state },
  ];

  return (
    <div className="space-y-4">
      <ListToolbar
        search={{
          id: "people-search",
          label: t("peopleSearchPlaceholder"),
          placeholder: t("peopleSearchPlaceholder"),
          value: search,
          onValueChange: setSearch,
        }}
      />
      <DataTable
        grid="people-directory"
        columns={columns}
        data={people}
        getRowId={(row) => String(row.userId)}
        getRowHref={href}
        getRowLabel={fullName}
        renderMobileRow={(row) => (
          <MobileLinkRow title={fullName(row)} href={href(row)}>
            {row.email && <span>{row.email}</span>}
            {badge(row)}
            {state(row)}
          </MobileLinkRow>
        )}
        loading={loading && page === null}
        error={
          error
            ? { message: errorMessage(error, t, t("couldNotLoadPeople")), onRetry: reload }
            : undefined
        }
        empty={{ title: t("noPeopleYet") }}
      />
      <RangePager offset={offset} pageSize={PAGE_SIZE} total={total} onOffsetChange={setOffset} />
    </div>
  );
}
