"use client";

import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { useState } from "react";
import { type Column, DataTable } from "@/components/common/data-table";
import { ListToolbar } from "@/components/common/list-toolbar";
import { SectionCard } from "@/components/common/section-card";
import { StatusBadge } from "@/components/common/status-badge";
import { errorMessage } from "@/components/logistics/ui";
import { Button } from "@/components/ui/button";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useServerResource } from "@/hooks/use-server-resource";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type PersonDirectoryEntry } from "@/lib/logistics";

// ── People tab: full roster finder, mirrors the mobile scanner directory ──

const PAGE_SIZE = 50;
const SEARCH_DEBOUNCE_MS = 300;

export function PeopleTab({ onOpenPerson }: { onOpenPerson: (userId: number) => void }) {
  const { t } = useLocale();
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
  const rangeStart = total === 0 ? 0 : offset + 1;
  const rangeEnd = Math.min(offset + PAGE_SIZE, total);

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
    <SectionCard variant="plain">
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
        columns={columns}
        data={people}
        getRowId={(row) => String(row.userId)}
        onRowClick={(row) => onOpenPerson(row.userId)}
        getRowLabel={(row) =>
          [row.name, row.surname].filter(Boolean).join(" ") || String(row.userId)
        }
        renderMobileRow={(row) => (
          <button
            type="button"
            onClick={() => onOpenPerson(row.userId)}
            className="button-interaction flex w-full items-start gap-2.5 px-2 py-3 text-left"
          >
            <span className="min-w-0 flex-1 space-y-1">
              <span className="block wrap-anywhere text-sm font-semibold">
                {[row.name, row.surname].filter(Boolean).join(" ") || `#${row.userId}`}
              </span>
              {row.email && (
                <span className="text-muted-foreground block wrap-anywhere text-xs">
                  {row.email}
                </span>
              )}
              <span className="text-muted-foreground block wrap-anywhere text-xs">
                {row.badgeId ?? t("noBadge")}
              </span>
              {renderStatuses(row)}
            </span>
            <CaretRightIcon
              aria-hidden="true"
              className="text-muted-foreground mt-1 size-4 shrink-0"
            />
          </button>
        )}
        loading={loading && page === null}
        error={
          error
            ? { message: errorMessage(error, t, t("couldNotLoadPeople")), onRetry: reload }
            : undefined
        }
        empty={{ title: t("noPeopleYet") }}
      />
      {total > 0 && (
        <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-muted-foreground text-xs">
            {t("rangeOfTotal", { start: rangeStart, end: rangeEnd, total })}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={offset === 0}
              onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
            >
              {t("previous")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={rangeEnd >= total}
              onClick={() => setOffset((o) => o + PAGE_SIZE)}
            >
              {t("next")}
            </Button>
          </div>
        </div>
      )}
    </SectionCard>
  );
}
