"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { type Column, DataTable } from "@/components/common/data-table";
import type { FilterDefinition } from "@/components/common/filter-menu";
import { IconButton } from "@/components/common/icon-button";
import { ListToolbar } from "@/components/common/list-toolbar";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import { type SponsorPage, SponsorPageSettings } from "@/components/common/sponsor-page-settings";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { Button } from "@/components/ui/button";
import { useViewedEditionKey } from "@/hooks/use-editions";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { ApiError, api, isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { writeServerState } from "@/lib/server-state";
import { useCan, useMe } from "@/lib/session";
import { type Company, type Draft, MerchEditor } from "./merch-editor";

type Item = Draft & { id: number; enterpriseName: string };
type Data = { enterprises: Company[]; items: Item[]; settings: SponsorPage };

export default function SponsorMerchPage() {
  const edition = useViewedEditionKey();
  return <SponsorMerch key={edition ?? "current"} edition={edition} />;
}

function SponsorMerch({ edition }: { edition: string | null }) {
  const { t } = useLocale();
  const me = useMe();
  const isMobile = useIsMobile();
  const canManage = useCan(CAPABILITIES.SPONSORS_MANAGE);
  const canView = canManage || Boolean(me?.isSponsorRep);
  const [deleteError, setDeleteError] = useState<unknown>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<Item | null>(null);
  const [pending, setPending] = useState(false);
  const [query, setQuery] = usePersistedState("merch-list:q", "");
  const [locations, setLocations] = usePersistedState<string[]>("merch-list:location", []);
  const [companyFilter, setCompanyFilter] = usePersistedState<string[]>("merch-list:company", []);
  const queryKey = ["sponsor-merch", edition];
  const {
    data,
    error,
    stale,
    refetch: load,
  } = useLiveQuery(
    async (signal) => {
      const [merch, settings] = await Promise.all([
        api.get<Omit<Data, "settings">>("/api/sponsor-merch", { signal }),
        api.get<SponsorPage>("/api/sponsor-pages/merch", { signal }),
      ]);
      return { ...merch, settings };
    },
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: queryKey, enabled: canView },
  );
  const loadError = error && (data === null || isNotFoundError(error)) ? error : null;

  if (!canView) return <AccessDenied ask={t("sponsorMerch")} />;
  if (loadError)
    return (
      <ContextualError
        message={apiErrorText(loadError, t, t("merchLoadError"))}
        onRetry={
          !(loadError instanceof ApiError) || loadError.status === 429 || loadError.status >= 500
            ? () => load()
            : undefined
        }
      />
    );

  const companies = data?.enterprises ?? [];
  const items = data?.items ?? [];
  const companyNames = new Map<number, string>([
    ...companies.map((company) => [company.id, company.name] as const),
    ...items.map((item) => [item.enterpriseId, item.enterpriseName] as const),
  ]);
  const manyCompanies =
    new Set([...companies.map((company) => company.id), ...items.map((i) => i.enterpriseId)]).size >
    1;
  const locationLabel = (item: Item) =>
    t(item.location === "stand" ? "merchStand" : "merchTotebag");
  const needle = normalizeSearchText(query.trim());
  const activeCompanies = manyCompanies ? companyFilter : [];
  const rows = items.filter(
    (row) =>
      (locations.length === 0 || locations.includes(row.location)) &&
      (activeCompanies.length === 0 || activeCompanies.includes(String(row.enterpriseId))) &&
      (!needle ||
        normalizeSearchText(
          `${row.item} ${row.observations} ${companyNames.get(row.enterpriseId) ?? ""}`,
        ).includes(needle)),
  );
  const hasFilters = Boolean(needle) || locations.length > 0 || activeCompanies.length > 0;

  function clearFilters() {
    setQuery("");
    setLocations([]);
    setCompanyFilter([]);
    document.getElementById("merch-search")?.focus();
  }

  function add() {
    const company = companies[0];
    if (company)
      setDraft({ enterpriseId: company.id, location: "totebag", item: "", observations: "" });
  }

  async function remove() {
    if (!deleting) return;
    setPending(true);
    setDeleteError(null);
    try {
      await api.delete(`/api/enterprises/${deleting.enterpriseId}/merch/${deleting.id}`);
      await load();
      setDeleting(null);
    } catch (error) {
      setDeleteError(error);
    } finally {
      setPending(false);
    }
  }

  const writableIds = new Set(companies.map((company) => company.id));
  const rowActions = (row: Item): RowAction[] =>
    writableIds.has(row.enterpriseId)
      ? [
          {
            id: "edit",
            label: t("merchEditNamed", { item: row.item }),
            icon: <PencilSimpleIcon aria-hidden="true" />,
            onSelect: () => setDraft(row),
          },
          {
            id: "delete",
            label: t("merchDeleteNamed", { item: row.item }),
            icon: <TrashIcon aria-hidden="true" />,
            destructive: true,
            onSelect: () => {
              setDeleteError(null);
              setDeleting(row);
            },
          },
        ]
      : [];

  const columns: Column<Item>[] = [
    {
      id: "item",
      header: t("merchItem"),
      width: "w-[28%]",
      sortValue: (row) => row.item.toLowerCase(),
      cell: (row) => <span className="block truncate font-medium">{row.item}</span>,
    },
    ...(manyCompanies
      ? [
          {
            id: "company",
            header: t("merchCompany"),
            width: "w-[20%]",
            sortValue: (row: Item) => (companyNames.get(row.enterpriseId) ?? "").toLowerCase(),
            cell: (row: Item) => (
              <span className="block truncate">{companyNames.get(row.enterpriseId)}</span>
            ),
          },
        ]
      : []),
    {
      id: "location",
      header: t("merchLocation"),
      width: "w-36",
      sortValue: locationLabel,
      cell: locationLabel,
    },
    {
      id: "observations",
      header: t("merchObservations"),
      cell: (row) => (
        <span className="text-muted-foreground line-clamp-2 whitespace-pre-wrap wrap-anywhere">
          {row.observations}
        </span>
      ),
    },
  ];

  const filters: FilterDefinition[] = [
    {
      id: "location",
      label: t("merchLocation"),
      icon: MapPinIcon,
      type: "multiple",
      value: locations,
      onChange: setLocations,
      options: (["totebag", "stand"] as const).map((value) => ({
        value,
        label: t(value === "stand" ? "merchStand" : "merchTotebag"),
        count: items.filter((row) => row.location === value).length,
      })),
    },
    ...(manyCompanies
      ? [
          {
            id: "company",
            label: t("merchCompany"),
            icon: BuildingsIcon,
            type: "multiple" as const,
            value: companyFilter,
            onChange: setCompanyFilter,
            options: [...companyNames.entries()].map(([id, name]) => ({
              value: String(id),
              label: name,
              count: items.filter((row) => row.enterpriseId === id).length,
            })),
          },
        ]
      : []),
  ];

  return (
    <PageLayout>
      {stale && <StaleDataNotice onRetry={() => load()} />}
      <PageHeader
        className="flex-row items-center justify-between gap-2 md:items-center"
        title={t("sponsorMerch")}
        state={
          items.length > 0 ? (
            <span className="text-muted-foreground text-xs tabular-nums">
              {t(items.length === 1 ? "merchCountOne" : "merchCountOther", { count: items.length })}
            </span>
          ) : undefined
        }
        primaryAction={
          isMobile ? (
            <IconButton label={t("merchAdd")} disabled={!companies.length} onClick={add}>
              <PlusIcon aria-hidden="true" />
            </IconButton>
          ) : (
            <Button disabled={!companies.length} onClick={add}>
              <PlusIcon aria-hidden="true" className="size-4" />
              {t("merchAdd")}
            </Button>
          )
        }
      />
      {data && (
        <SponsorPageSettings
          page="merch"
          settings={data.settings}
          canManage={canManage}
          onChange={(settings) => writeServerState(queryKey, { ...data, settings })}
        />
      )}
      <div className="space-y-4">
        <ListToolbar
          search={{
            id: "merch-search",
            label: t("merchSearch"),
            value: query,
            onValueChange: setQuery,
          }}
          filters={filters}
        />
        {hasFilters && (
          <span
            role="status"
            aria-live="polite"
            className="text-muted-foreground block text-xs tabular-nums"
          >
            {t("tableResultCount", { count: rows.length })}
          </span>
        )}
        <DataTable
          columns={columns}
          data={rows}
          getRowId={(row) => String(row.id)}
          stateKey="merch-list"
          rowActions={rowActions}
          renderMobileRow={(row) => (
            <div className="flex min-w-0 items-start gap-2 px-2 py-3">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-semibold wrap-anywhere">{row.item}</p>
                {manyCompanies && (
                  <p className="text-sm wrap-anywhere">{companyNames.get(row.enterpriseId)}</p>
                )}
                <p className="text-muted-foreground text-xs">{locationLabel(row)}</p>
                {row.observations && (
                  <p className="text-muted-foreground line-clamp-3 text-sm whitespace-pre-wrap wrap-anywhere">
                    {row.observations}
                  </p>
                )}
              </div>
              <RowActions actions={rowActions(row)} />
            </div>
          )}
          pageSize={50}
          loading={!data}
          empty={{ title: t("merchEmpty") }}
          filteredEmpty={{ active: hasFilters, onClear: clearFilters }}
        />
      </div>
      {draft && (
        <MerchEditor
          initial={draft}
          companies={companies}
          onClose={() => setDraft(null)}
          onSaved={async () => {
            await load();
            setDraft(null);
          }}
        />
      )}
      <AlertModal
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={t("merchDeleteConfirm")}
        description={t("merchDeleteDescription", { item: deleting?.item ?? "" })}
        cancelLabel={t("cancel")}
        confirmLabel={t("merchDelete")}
        destructive
        pending={pending}
        onConfirm={remove}
      >
        {deleteError ? (
          <ContextualError message={apiErrorText(deleteError, t, t("merchDeleteError"))} />
        ) : null}
      </AlertModal>
    </PageLayout>
  );
}
