"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import type { FilterDefinition } from "@/components/common/filter-menu";
import { IconButton } from "@/components/common/icon-button";
import { ListToolbar } from "@/components/common/list-toolbar";
import { PageHeader } from "@/components/common/page-header";
import { PageInstructions } from "@/components/common/page-instructions";
import { PageLayout } from "@/components/common/page-layout";
import { type SponsorPage, SponsorPageSettings } from "@/components/common/sponsor-page-settings";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { useCan, useMe } from "@/lib/session";
import { toast } from "@/lib/toast";
import { subscribeViewedEdition } from "@/lib/viewed-edition";
import { type Company, type Draft, type Item, LOCATIONS, MerchTable } from "./merch-table";
import { MerchVersionHistory } from "./version-history";

type Data = { enterprises: Company[]; items: Item[]; settings: SponsorPage };

export default function SponsorMerchPage() {
  const { t } = useLocale();
  const me = useMe();
  const isMobile = useIsMobile();
  const canManage = useCan(CAPABILITIES.SPONSORS_MANAGE);
  const canView = canManage || Boolean(me?.isSponsorRep);
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [deleteError, setDeleteError] = useState<unknown>(null);
  const [query, setQuery] = usePersistedState("merch-list:q", "");
  const [locations, setLocations] = usePersistedState<string[]>("merch-list:location", []);
  const [companyFilter, setCompanyFilter] = usePersistedState<string[]>("merch-list:company", []);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  useUnsavedChangesGuard(Boolean(draft?.item || draft?.observations));
  const [deleting, setDeleting] = useState<Item | null>(null);
  const [pending, setPending] = useState(false);
  const loadVersion = useRef(0);
  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    setLoadError(null);
    try {
      const [merch, settings] = await Promise.all([
        api.get<Data>("/api/sponsor-merch"),
        api.get<SponsorPage>("/api/sponsor-pages/merch"),
      ]);
      if (version !== loadVersion.current) return;
      setData({ ...merch, settings });
    } catch (error) {
      if (version === loadVersion.current) setLoadError(error);
    }
  }, []);
  useEffect(() => {
    if (canView) void load();
  }, [canView, load]);
  useEffect(
    () =>
      subscribeViewedEdition(() => {
        setData(null);
        setDraft(null);
        setDeleting(null);
        if (canView) void load();
      }),
    [canView, load],
  );
  if (!canView) return <AccessDenied ask={t("sponsorMerch")} />;

  const companies = data?.enterprises ?? [];
  const items = data?.items ?? [];
  const writableIds = new Set(companies.map((company) => company.id));
  const manyCompanies = companies.length > 1;
  const companyName = new Map(companies.map((company) => [company.id, company.name]));
  const companyOrder = new Map(companies.map((company, index) => [company.id, index]));
  const needle = normalizeSearchText(query.trim());
  // A remembered company filter must not hide rows from a user who cannot see its control.
  const activeCompanies = manyCompanies ? companyFilter : [];
  const matches = (row: Draft & { enterpriseName?: string }) =>
    (locations.length === 0 || locations.includes(row.location)) &&
    (activeCompanies.length === 0 || activeCompanies.includes(String(row.enterpriseId))) &&
    (!needle ||
      normalizeSearchText(
        `${row.item} ${row.observations} ${companyName.get(row.enterpriseId) ?? row.enterpriseName ?? ""}`,
      ).includes(needle));
  const rows = items
    .filter(matches)
    .sort(
      (a, b) =>
        (companyOrder.get(a.enterpriseId) ?? 0) - (companyOrder.get(b.enterpriseId) ?? 0) ||
        a.id - b.id,
    );
  const hasFilters = Boolean(needle) || locations.length > 0 || activeCompanies.length > 0;

  function clearFilters() {
    setQuery("");
    setLocations([]);
    setCompanyFilter([]);
    document.getElementById("merch-search")?.focus();
  }

  function add(enterpriseId = companies[0]?.id) {
    if (draft) document.getElementById("merch-draft-item")?.focus();
    else if (enterpriseId !== undefined)
      setDraft({ enterpriseId, location: "totebag", item: "", observations: "" });
  }

  async function create() {
    if (!draft) return;
    setSaving(true);
    const { enterpriseId, ...body } = { ...draft, item: draft.item.trim() };
    try {
      await api.post(`/api/enterprises/${enterpriseId}/merch`, body);
      // The new row must not vanish behind the filters it does not match.
      if (!matches({ enterpriseId, ...body })) clearFilters();
      await load();
      setDraft(null);
    } catch (error) {
      toast.error(apiErrorText(error, t, t("merchSaveError")), body.item);
    } finally {
      setSaving(false);
    }
  }

  async function save(row: Item, patch: Partial<Draft>) {
    const updated = await api.patch<Item>(
      `/api/enterprises/${row.enterpriseId}/merch/${row.id}`,
      patch,
    );
    // Only the saved fields: a slower sibling response must not undo a later edit.
    const saved = Object.fromEntries(
      Object.keys(patch).map((key) => [key, updated[key as keyof Draft]]),
    );
    setData(
      (current) =>
        current && {
          ...current,
          items: current.items.map((item) => (item.id === row.id ? { ...item, ...saved } : item)),
        },
    );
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

  const filters: FilterDefinition[] = [
    {
      id: "location",
      label: t("merchLocation"),
      icon: MapPinIcon,
      type: "multiple",
      value: locations,
      onChange: setLocations,
      options: LOCATIONS.map((value) => ({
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
            options: companies.map((company) => ({
              value: String(company.id),
              label: company.name,
              count: items.filter((row) => row.enterpriseId === company.id).length,
            })),
          },
        ]
      : []),
  ];

  return (
    <PageLayout>
      <PageHeader
        className="flex-row items-center justify-between gap-2 md:items-center"
        title={t("sponsorMerch")}
        state={
          items.length > 0 ? (
            <span className="text-muted-foreground text-xs tabular-nums">
              {t(items.length === 1 ? "merchCountOne" : "merchCountOther", {
                count: items.length,
              })}
            </span>
          ) : undefined
        }
        secondaryActions={
          data && (
            <SponsorPageSettings
              page="merch"
              settings={data.settings}
              canManage={canManage}
              onChange={(settings) => setData((current) => current && { ...current, settings })}
            />
          )
        }
        primaryAction={
          <div className="flex gap-2">
            <MerchVersionHistory onRestored={load} />
            {isMobile ? (
              <IconButton label={t("merchAdd")} disabled={!companies.length} onClick={() => add()}>
                <PlusIcon aria-hidden="true" />
              </IconButton>
            ) : (
              <Button disabled={!companies.length} onClick={() => add()}>
                <PlusIcon aria-hidden="true" className="size-4" />
                {t("merchAdd")}
              </Button>
            )}
          </div>
        }
      />
      {loadError ? (
        <ContextualError
          message={apiErrorText(loadError, t, t("merchLoadError"))}
          onRetry={
            !(loadError instanceof ApiError) || loadError.status === 429 || loadError.status >= 500
              ? load
              : undefined
          }
        />
      ) : (
        <>
          {data && <PageInstructions page="merch" body={data.settings.body} />}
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
            <MerchTable
              rows={rows}
              companies={companies}
              writableIds={writableIds}
              loading={!data}
              empty={
                hasFilters ? (
                  <EmptyState
                    title={t("noFilteredResults")}
                    action={
                      <Button variant="outline" onClick={clearFilters}>
                        {t("clearFilters")}
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState title={t("merchEmpty")} />
                )
              }
              draft={draft}
              saving={saving}
              onDraftChange={setDraft}
              onInsert={add}
              onCreate={create}
              onSave={save}
              onDelete={(row) => {
                setDeleteError(null);
                setDeleting(row);
              }}
            />
          </div>
        </>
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
