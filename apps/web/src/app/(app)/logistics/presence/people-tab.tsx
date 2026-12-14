"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { type Column, DataTable } from "@/components/common/data-table";
import { ListToolbar } from "@/components/common/list-toolbar";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { RangePager } from "@/components/common/range-pager";
import { StatusBadge } from "@/components/common/status-badge";
import { errorMessage } from "@/components/logistics/ui";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useServerResource } from "@/hooks/use-server-resource";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, logisticsPersonHref, type PersonDirectoryEntry } from "@/lib/logistics";

// H22/H24: the roster is the way into one person's badge and presence corrections.

const PAGE_SIZE = 50;
const SEARCH_DEBOUNCE_MS = 300;

export function PeopleTab() {
  const { t } = useLocale();
  const router = useRouter();
  const openPerson = (row: PersonDirectoryEntry) => router.push(logisticsPersonHref(row.userId));
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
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

  const renderStatuses = (row: PersonDirectoryEntry) => (
    <span className="flex flex-wrap gap-x-4 gap-y-1.5">
      <StatusBadge tone={row.confirmed ? "success" : "warning"}>
        {row.confirmed ? t("confirmed") : t("notConfirmed")}
      </StatusBadge>
      <StatusBadge tone={row.eventAccess ? "success" : "danger"}>
        {row.eventAccess ? t("eventAccessStatus") : t("noEventAccessStatus")}
      </StatusBadge>
      <StatusBadge tone={row.present ? "success" : "neutral"}>
        {row.present ? t("currentlyInside") : t("currentlyOutside")}
      </StatusBadge>
    </span>
  );

  const columns: Column<PersonDirectoryEntry>[] = [
    {
      id: "user",
      header: t("columnUser"),
      cell: (row) => {
        const name = [row.name, row.surname].filter(Boolean).join(" ").trim();
        return name ? (
          <span>{name}</span>
        ) : (
          <span className="text-muted-foreground font-mono text-sm">#{row.userId}</span>
        );
      },
    },
    {
      id: "email",
      header: t("email"),
      cell: (row) => row.email ?? "—",
    },
    {
      id: "badge",
      header: t("badge"),
      cell: (row) => row.badgeId ?? t("noBadge"),
    },
    {
      id: "status",
      header: t("statusColumn"),
      cell: renderStatuses,
    },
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
        onRowClick={openPerson}
        getRowLabel={(row) =>
          [row.name, row.surname].filter(Boolean).join(" ") || String(row.userId)
        }
        renderMobileRow={(row) => (
          <MobileLinkRow
            title={[row.name, row.surname].filter(Boolean).join(" ") || `#${row.userId}`}
            onOpen={() => openPerson(row)}
          >
            {row.email && <span>{row.email}</span>}
            <span>{row.badgeId ?? t("noBadge")}</span>
            {renderStatuses(row)}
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
