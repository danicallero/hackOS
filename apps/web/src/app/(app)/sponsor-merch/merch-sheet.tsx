"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import type { FilterDefinition } from "@/components/common/filter-menu";
import { IconButton } from "@/components/common/icon-button";
import { PageInstructions } from "@/components/common/page-instructions";
import { type SponsorPage, SponsorPageSettings } from "@/components/common/sponsor-page-settings";
import { inScope, type SheetScope, scopeFirst } from "@/components/common/sponsor-sheet/scope";
import { SponsorSheet } from "@/components/common/sponsor-sheet/sponsor-sheet";
import type { SheetCompany } from "@/components/common/sponsor-sheet/types";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { useCan, useMe } from "@/lib/session";
import { subscribeViewedEdition } from "@/lib/viewed-edition";
import { type Draft, type Item, LOCATIONS, locationKey, merchColumns } from "./merch-columns";
import { MerchVersionHistory } from "./version-history";

type Data = { enterprises: SheetCompany[]; items: Item[]; settings: SponsorPage };

/** H72: merchandising as an embeddable sheet; the host supplies layout and heading. */
export function MerchSheet({
  scope,
  companyId,
  header,
}: {
  scope: SheetScope;
  companyId?: number;
  header?: (actions: React.ReactNode) => React.ReactNode;
}) {
  const { t } = useLocale();
  const me = useMe();
  const canManage = useCan(CAPABILITIES.SPONSORS_MANAGE);
  const canView = canManage || Boolean(me?.isSponsorRep);
  const historyParam = useSearchParams().get("history") === "1";
  const [openHistory] = useState(historyParam);
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [deleteError, setDeleteError] = useState<unknown>(null);
  const [locations, setLocations] = usePersistedState<string[]>("merch-list:location", []);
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
        setDeleting(null);
        if (canView) void load();
      }),
    [canView, load],
  );
  if (!canView)
    return (
      <>
        {header?.(null)}
        <AccessDenied ask={t("sponsorMerch")} />
      </>
    );

  const companies = data?.enterprises ?? [];
  const items = data?.items ?? [];
  const writable = scopeFirst(
    scope,
    companies.filter((company) => inScope(scope, company.id)),
  );
  const writableIds = new Set(writable.map((company) => company.id));

  async function create(draft: Draft) {
    const { enterpriseId, ...body } = { ...draft, item: draft.item.trim() };
    await api.post(`/api/enterprises/${enterpriseId}/merch`, body);
    await load();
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
        label: t(locationKey(value)),
        count: items.filter((row) => row.location === value).length,
      })),
    },
  ];

  return (
    <SponsorSheet<Item, Draft>
      id="merch"
      stack="3xl"
      failure={
        loadError ? (
          <ContextualError
            message={apiErrorText(loadError, t, t("merchLoadError"))}
            onRetry={
              !(loadError instanceof ApiError) ||
              loadError.status === 429 ||
              loadError.status >= 500
                ? load
                : undefined
            }
          />
        ) : undefined
      }
      header={header}
      notice={
        data && (
          <PageInstructions
            page="merch"
            body={data.settings.body}
            dueDate={data.settings.dueDate}
          />
        )
      }
      actions={
        <>
          <MerchVersionHistory onRestored={load} defaultOpen={openHistory} />
          {data && (
            <SponsorPageSettings
              page="merch"
              settings={data.settings}
              canManage={canManage}
              onChange={(settings) => setData((current) => current && { ...current, settings })}
            />
          )}
        </>
      }
      searchLabel={t("merchSearch")}
      companyId={companyId}
      searchText={(row) => `${row.item} ${row.observations}`}
      filters={filters}
      passes={(row) => locations.length === 0 || locations.includes(row.location)}
      onClearFilters={() => setLocations([])}
      columns={merchColumns(t, save)}
      companyLabel={t("merchCompany")}
      companies={scopeFirst(scope, companies)}
      onMove={(row, enterpriseId) => save(row, { enterpriseId })}
      moveErrorMessage={t("merchSaveError")}
      rows={items}
      loading={!data}
      emptyTitle={t("merchEmpty")}
      writable={(row) => writableIds.has(row.enterpriseId)}
      rowName={(row) => row.item}
      rowActions={(row) =>
        writableIds.has(row.enterpriseId) && (
          <IconButton
            variant="ghost"
            size="icon-sm"
            className="text-destructive"
            label={t("merchDeleteNamed", { item: row.item })}
            onClick={() => {
              setDeleteError(null);
              setDeleting(row);
            }}
          >
            <TrashIcon className="size-4" aria-hidden="true" />
          </IconButton>
        )
      }
      add={{
        label: t("merchAdd"),
        companies: writable,
        empty: (enterpriseId) => ({
          enterpriseId,
          location: "totebag",
          item: "",
          observations: "",
        }),
        ready: (draft) => draft.item.trim().length > 0,
        dirty: (draft) => Boolean(draft.item || draft.observations),
        create,
        errorMessage: t("merchSaveError"),
        errorTitle: (draft) => draft.item.trim(),
        insertLabel: (company) => t("merchAddFor", { company }),
      }}
    >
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
    </SponsorSheet>
  );
}
