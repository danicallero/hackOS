"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { type Column, DataTable } from "@/components/common/data-table";
import { ListToolbar } from "@/components/common/list-toolbar";
import { MobileLinkRow, MobileRow } from "@/components/common/mobile-row";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { RangePager } from "@/components/common/range-pager";
import { UserAvatar } from "@/components/common/user-avatar";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";

/** What `GET /api/users` answers a scanning volunteer without `users:read` (H8, H22, H25). */
interface ScanPerson {
  id: number;
  name: string | null;
  surname: string | null;
  image: string | null;
  badgeId: string | null;
  visibleRoleName: string | null;
}

const PAGE_SIZE = 50;

/** People › All for scanning volunteers: who someone is and which badge they carry. */
export function ScanPeopleView({ nav }: { nav: React.ReactNode }) {
  const { t } = useLocale();
  const canAccredit = useCan(CAPABILITIES.ACCREDIT_SCAN);
  const [search, setSearch] = usePersistedState("scan-people:q", "");
  const [offset, setOffset] = usePersistedState("scan-people:offset", 0);
  const query = useDebouncedValue(search.trim(), 250);
  const page = useServerResource(["users", "scan", query, offset], (signal) =>
    api.get<{ users: ScanPerson[]; total: number }>("/api/users", {
      query: { q: query || undefined, limit: PAGE_SIZE, offset },
      signal,
    }),
  );
  const people = page.data?.users ?? [];
  const name = (row: ScanPerson) =>
    [row.name, row.surname].filter(Boolean).join(" ").trim() || `#${row.id}`;
  // Only an accreditation volunteer has a record to open: the badge section.
  const href = (row: ScanPerson) => (canAccredit ? `/users/${row.id}?tab=attendance` : null);

  const columns: Column<ScanPerson>[] = [
    {
      id: "name",
      header: t("name"),
      cell: (row) => (
        <span className="flex min-w-0 items-center gap-2">
          <UserAvatar
            name={name(row)}
            userId={row.id}
            image={row.image}
            decorative
            className="size-7"
          />
          <span className="truncate font-medium">{name(row)}</span>
        </span>
      ),
    },
    {
      id: "role",
      header: t("colRole"),
      attribute: (row) => row.visibleRoleName,
      cell: (row) => row.visibleRoleName,
    },
    {
      id: "badge",
      header: t("badge"),
      attribute: (row) => row.badgeId,
      cell: (row) => row.badgeId && <span className="font-mono text-xs">{row.badgeId}</span>,
    },
  ];

  return (
    <PageLayout width="workspace">
      <PageHeader title={t("workspacePeople")} nav={nav} />
      <div className="space-y-4">
        <ListToolbar
          search={{
            id: "user-search",
            label: t("searchUsers"),
            value: search,
            onValueChange: (value) => {
              setSearch(value);
              setOffset(0);
            },
          }}
        />
        <DataTable
          columns={columns}
          data={people}
          getRowId={(row) => String(row.id)}
          getRowHref={canAccredit ? href : undefined}
          hideConstantColumns
          renderMobileRow={(row) => {
            const facts = (
              <>
                {row.visibleRoleName && <span>{row.visibleRoleName}</span>}
                {row.badgeId && <span className="font-mono">{row.badgeId}</span>}
              </>
            );
            const target = href(row);
            return target ? (
              <MobileLinkRow title={name(row)} href={target}>
                {facts}
              </MobileLinkRow>
            ) : (
              <MobileRow title={name(row)} name={name(row)}>
                {facts}
              </MobileRow>
            );
          }}
          loading={page.loading && page.data === null}
          error={
            page.error
              ? {
                  message: apiErrorText(page.error, t, t("couldNotLoadUsers")),
                  onRetry: page.reload,
                }
              : undefined
          }
          empty={{ title: t("noUsersYet"), art: "people" }}
          filteredEmpty={{ active: query.length > 0, onClear: () => setSearch("") }}
        />
        <RangePager
          offset={offset}
          pageSize={PAGE_SIZE}
          total={page.data?.total ?? 0}
          onOffsetChange={setOffset}
        />
      </div>
    </PageLayout>
  );
}
