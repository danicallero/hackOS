"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { EyeSlashIcon } from "@phosphor-icons/react/dist/csr/EyeSlash";
import { ListNumbersIcon } from "@phosphor-icons/react/dist/csr/ListNumbers";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { QuestionIcon } from "@phosphor-icons/react/dist/csr/Question";
import { TableIcon } from "@phosphor-icons/react/dist/csr/Table";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { DataTable } from "@/components/common/data-table";
import { ListToolbar } from "@/components/common/list-toolbar";
import { ObjectViewsNav } from "@/components/common/object-views-nav";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { SegmentedControl } from "@/components/common/segmented-control";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { useHeldList } from "@/hooks/use-held-list";
import { useLiveQuery } from "@/hooks/use-live-query";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { api, isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import type { Enterprise } from "@/lib/enterprises";
import { useLocale } from "@/lib/i18n";
import { enterprisesResource, fetchListResource } from "@/lib/list-resources";
import { allowedViews, COMPANY_VIEWS, resolveView } from "@/lib/object-views";
import { normalizeSearchText } from "@/lib/search-text";
import { useCan, useMe, useSessionContext } from "@/lib/session";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import { showErrorToast, toast } from "@/lib/toast";
import { StandsView } from "../company-tags/stands-view";
import { MerchSheet } from "../sponsor-merch/merch-sheet";
import { CreateEnterpriseModal } from "./create-enterprise-modal";
import {
  buildEnterpriseColumns,
  ENTERPRISE_TABLE_CLASS,
  EnterpriseMobileRow,
  enterpriseHref,
  enterpriseRowActions,
} from "./enterprise-columns";
import { GroupedEnterprises } from "./grouped-enterprises";

const ALL = "all";
const NONE = "none";

export default function EnterprisesPage() {
  const { t } = useLocale();
  const canManage = useCan(CAPABILITIES.SPONSORS_MANAGE);
  const me = useMe();
  const { canAny } = useSessionContext();
  const requested = useSearchParams().get("view");
  const linkedCompany = useLinkedCompany();
  const router = useRouter();
  const represents = !canManage && Boolean(me?.isSponsorRep);
  useEffect(() => {
    if (represents) router.replace(sponsorLogisticsHref("company"));
  }, [represents, router]);
  if (represents) return null;
  const view = resolveView(allowedViews(COMPANY_VIEWS, canAny), requested);
  const nav = view && (
    <ObjectViewsNav views={COMPANY_VIEWS} current={view.id} label={t("companyViews")} />
  );
  if (view?.id === "stands") return <StandsView nav={nav} />;
  if (view?.id === "merch") {
    return (
      <PageLayout width="workspace">
        <MerchSheet
          scope="all"
          companyId={linkedCompany}
          header={(actions, create) => (
            <PageHeader
              title={t("enterprises")}
              nav={nav}
              primaryAction={create}
              secondaryActions={actions}
            />
          )}
        />
      </PageLayout>
    );
  }
  return <ManagedEnterprises canManage={canManage} nav={nav} />;
}

/** Applied once: the address must not keep reapplying it. */
function useLinkedCompany(): number | undefined {
  const router = useRouter();
  const params = useSearchParams();
  const requested = Number(params.get("company")) || undefined;
  const [companyId] = useState(requested);
  useEffect(() => {
    if (!requested) return;
    const view = params.get("view");
    router.replace(view ? `/enterprises?view=${view}` : "/enterprises", { scroll: false });
  }, [requested, params, router]);
  return companyId;
}

function ManagedEnterprises({ canManage, nav }: { canManage: boolean; nav: React.ReactNode }) {
  const { t } = useLocale();
  const router = useRouter();
  // A failed background refetch keeps the list and selection (#1012).
  const {
    data,
    error,
    loading,
    stale,
    staleError,
    refetch: load,
  } = useLiveQuery(
    (signal) => fetchListResource<{ enterprises: Enterprise[] }>(enterprisesResource, signal),
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: enterprisesResource.key, enabled: canManage },
  );
  const enterprises = useMemo(() => data?.enterprises ?? [], [data]);
  const loadError =
    error && (data === null || isNotFoundError(error))
      ? apiErrorText(error, t, t("couldNotLoadEnterprises"))
      : null;
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState<"show" | "hide" | null>(null);
  const [view, setView] = usePersistedState("enterprises-list:view", "table");
  const [query, setQuery] = usePersistedState("enterprises-list:query", "");
  const [kindFilter, setKindFilter] = usePersistedState("enterprises-list:kind", ALL);
  const [priorityFilter, setPriorityFilter] = usePersistedState<string[]>(
    "enterprises-list:priority",
    [],
  );
  const [reordering, setReordering] = useState(false);
  // Keep the selection across live refreshes (#1012).
  const [syncedData, setSyncedData] = useState(data);
  if (data !== syncedData) {
    setSyncedData(data);
    const remaining = new Set(enterprises.map((e) => String(e.id)));
    setSelectedIds((current) => {
      const next = new Set([...current].filter((id) => remaining.has(id)));
      return next.size === current.size ? current : next;
    });
  }

  const columns = useMemo(() => buildEnterpriseColumns(t), [t]);

  const priorityOptions = useMemo(
    () =>
      [...new Set(enterprises.map((e) => e.priority))]
        .sort((a, b) => (a ?? Number.POSITIVE_INFINITY) - (b ?? Number.POSITIVE_INFINITY))
        .map((priority) => ({
          value: priority == null ? NONE : String(priority),
          label: priority == null ? t("noPriority") : t("priorityGroupLabel", { priority }),
        })),
    [enterprises, t],
  );
  const visible = useMemo(() => {
    const search = normalizeSearchText(query);
    return enterprises.filter(
      (e) =>
        normalizeSearchText(`${e.name} ${e.website ?? ""}`).includes(search) &&
        (kindFilter === ALL || e.kind === kindFilter) &&
        (priorityFilter.length === 0 ||
          priorityFilter.includes(e.priority == null ? NONE : String(e.priority))),
    );
  }, [enterprises, query, kindFilter, priorityFilter]);
  // H55: moving or hiding a company keeps its row until the filters change.
  const held = useHeldList(visible, (e) => e.id, {
    scope: JSON.stringify([query, kindFilter, priorityFilter]),
    source: enterprises,
  });
  const hasFilters = Boolean(query.trim()) || kindFilter !== ALL || priorityFilter.length > 0;
  const clearFilters = () => {
    setQuery("");
    setKindFilter(ALL);
    setPriorityFilter([]);
  };

  const reorder = useCallback(
    async (ids: number[], priority: number) => {
      setReordering(true);
      try {
        await api.post("/api/enterprises/reorder", { ids, priority });
        void load();
      } catch (err) {
        toast.error(apiErrorText(err, t, t("couldNotReorder")), t("toastCompanyOrder"));
      } finally {
        setReordering(false);
      }
    },
    [load, t],
  );

  const setVisibility = useCallback(
    async (ids: number[], visible: boolean) => {
      setBulkBusy(visible ? "show" : "hide");
      try {
        await api.post("/api/enterprises/visibility", { ids, visible });
        const target = visible ? "visible" : "hidden";
        const selected = enterprises.filter((enterprise) => ids.includes(enterprise.id));
        const changed = selected.filter((enterprise) => enterprise.visibility !== target);
        // Either change clears a scheduled publication, which this call cannot give back.
        const reversible =
          changed.length > 0 && selected.every((enterprise) => !enterprise.available_from);
        const restore = () =>
          api
            .post("/api/enterprises/visibility", {
              ids: changed.map((enterprise) => enterprise.id),
              visible: !visible,
            })
            .then(
              () => load(),
              (err) => showErrorToast(err, t("toastCompanyVisibility")),
            );
        toast.success(
          visible
            ? ids.length === 1
              ? t("madeVisibleEnterpriseOne", { count: ids.length })
              : t("madeVisibleEnterpriseOther", { count: ids.length })
            : ids.length === 1
              ? t("hidEnterpriseOne", { count: ids.length })
              : t("hidEnterpriseOther", { count: ids.length }),
          {
            compactTitle: t("toastCompanyVisibility"),
            undo: reversible ? () => void restore() : undefined,
          },
        );
        void load();
        return true;
      } catch (err) {
        toast.error(
          apiErrorText(err, t, t("couldNotUpdateVisibility")),
          t("toastCompanyVisibility"),
        );
        return false;
      } finally {
        setBulkBusy(null);
      }
    },
    [enterprises, load, t],
  );
  const bulkVisibility = async (visible: boolean) => {
    if (await setVisibility([...selectedIds].map(Number), visible)) setSelectedIds(new Set());
  };
  const rowVisibility = (enterprise: Enterprise, visible: boolean) =>
    void setVisibility([enterprise.id], visible);

  if (!canManage) {
    return <AccessDenied ask={t("sponsorsAccessDeniedDesc")} />;
  }

  const openCreate = () => setCreateOpen(true);

  return (
    <PageLayout width="workspace">
      {stale && <StaleDataNotice error={staleError} onRetry={() => load()} />}
      <PageHeader
        title={t("enterprises")}
        nav={nav}
        secondaryActions={
          <LinkButton variant="outline" href="/sponsor-faq">
            <QuestionIcon aria-hidden="true" />
            {t("companyFaqTitle")}
          </LinkButton>
        }
        primaryAction={
          <Button onClick={openCreate}>
            <PlusIcon aria-hidden="true" className="size-4" />
            {t("createEnterprise")}
          </Button>
        }
      />

      <div className="flex flex-col gap-4">
        {/* docs/design/ui-standard.md §3: a first-time empty list replaces the toolbar too. */}
        {(loading || loadError || enterprises.length > 0) && (
          <ListToolbar
            selection={{
              count: selectedIds.size,
              onClear: () => setSelectedIds(new Set()),
              actions: (
                <>
                  <Button
                    variant="outline"
                    disabled={bulkBusy !== null}
                    onClick={() => bulkVisibility(true)}
                    loading={bulkBusy === "show"}
                  >
                    <EyeIcon aria-hidden="true" className="size-4" />
                    {t("makeVisible")}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={bulkBusy !== null}
                    onClick={() => bulkVisibility(false)}
                    loading={bulkBusy === "hide"}
                  >
                    <EyeSlashIcon aria-hidden="true" className="size-4" />
                    {t("hide")}
                  </Button>
                </>
              ),
            }}
            scope={
              <SegmentedControl
                label={t("enterprises")}
                value={view}
                onValueChange={setView}
                items={[
                  { value: "table", label: t("viewTable"), icon: TableIcon },
                  { value: "priority", label: t("viewByPriority"), icon: ListNumbersIcon },
                ]}
              />
            }
            search={{
              label: t("searchEnterprisesPlaceholder"),
              placeholder: t("searchEnterprisesPlaceholder"),
              value: query,
              onValueChange: setQuery,
            }}
            filters={[
              {
                id: "kind",
                label: t("enterpriseKindLabel"),
                icon: BuildingsIcon,
                type: "single",
                value: kindFilter,
                resetValue: ALL,
                onChange: setKindFilter,
                options: [
                  { value: ALL, label: t("allGroups") },
                  { value: "sponsor", label: t("enterpriseKindSponsor") },
                  { value: "collaborator", label: t("enterpriseKindCollaborator") },
                ],
              },
              {
                id: "priority",
                label: t("priorityLabel"),
                icon: ListNumbersIcon,
                type: "multiple",
                value: priorityFilter,
                onChange: setPriorityFilter,
                options: priorityOptions,
              },
            ]}
            feedback={
              <p role="status" className="sr-only">
                {!loading && !loadError && t("tableResultCount", { count: held.items.length })}
              </p>
            }
          />
        )}

        <div>
          {view === "priority" && held.items.length > 0 ? (
            <GroupedEnterprises
              enterprises={enterprises}
              visible={held.items}
              columns={columns}
              busy={reordering}
              onMove={reorder}
              onVisibility={rowVisibility}
            />
          ) : (
            <DataTable
              label={t("enterprises")}
              tableClassName={ENTERPRISE_TABLE_CLASS}
              columns={columns}
              data={held.items}
              getRowId={(e) => String(e.id)}
              getRowHref={enterpriseHref}
              hideConstantColumns
              stateKey="enterprises-table"
              rowName={(e) => e.name}
              rowActions={(e) => enterpriseRowActions(e, t, rowVisibility)}
              renderMobileRow={(e) => (
                <EnterpriseMobileRow enterprise={e} onVisibility={rowVisibility} />
              )}
              loading={loading}
              error={
                loadError
                  ? { title: t("couldNotLoadEnterprises"), cause: error, onRetry: () => load() }
                  : undefined
              }
              filteredEmpty={{ active: hasFilters, onClear: clearFilters }}
              selectable
              selectedIds={selectedIds}
              onSelectionChange={setSelectedIds}
              empty={{
                title: t("noEnterprisesYetTitle"),
                art: "stand",
                description: t("createFirstSponsorEnterprise"),
              }}
            />
          )}
        </div>
      </div>

      <CreateEnterpriseModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={async (created) => {
          setCreateOpen(false);
          void load();
          router.push(`/enterprises/${created.id}`);
        }}
      />
    </PageLayout>
  );
}
