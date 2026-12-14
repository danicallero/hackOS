"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { EyeSlashIcon } from "@phosphor-icons/react/dist/csr/EyeSlash";
import { ListNumbersIcon } from "@phosphor-icons/react/dist/csr/ListNumbers";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { DataTable } from "@/components/common/data-table";
import { EDITABLE_ROW_ACTIONS_WIDTH } from "@/components/common/editable-row-actions";
import { IconButton } from "@/components/common/icon-button";
import { ListToolbar } from "@/components/common/list-toolbar";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { TabBar } from "@/components/common/tab-bar";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { api, isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { enterprisesResource, fetchListResource } from "@/lib/list-resources";
import { normalizeSearchText } from "@/lib/search-text";
import { peekServerState, writeServerState } from "@/lib/server-state";
import { useCan, useMe } from "@/lib/session";
import { toast } from "@/lib/toast";
import { CreateEnterpriseModal } from "./create-enterprise-modal";
import {
  buildEnterpriseColumns,
  ENTERPRISE_GRID,
  ENTERPRISE_TABLE_CLASS,
  EnterpriseMobileRow,
  type EnterprisePatch,
  EnterpriseRowActions,
} from "./enterprise-columns";
import { GroupedEnterprises } from "./grouped-enterprises";
import type { Enterprise } from "./shared";

const ALL = "all";
const NONE = "none";

export default function EnterprisesPage() {
  const { t } = useLocale();
  const router = useRouter();
  const canManage = useCan(CAPABILITIES.SPONSORS_MANAGE);
  const me = useMe();
  const isMobile = useIsMobile();
  // Soft, in-place refresh when another admin creates/edits an enterprise
  // elsewhere. A failed background refetch keeps the list and selection (#1012).
  const {
    data,
    error,
    loading: listLoading,
    stale,
    refetch: load,
  } = useLiveQuery(
    (signal) => fetchListResource<{ enterprises: Enterprise[] }>(enterprisesResource, signal),
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: enterprisesResource.key, enabled: canManage },
  );
  const enterprises = useMemo(() => data?.enterprises ?? [], [data]);
  const listError =
    error && (data === null || isNotFoundError(error))
      ? apiErrorText(error, t, t("couldNotLoadEnterprises"))
      : null;
  // A sponsor representative without manage access loads their own enterprise instead.
  const [sponsorLoading, setSponsorLoading] = useState(true);
  const [sponsorError, setSponsorError] = useState<string | null>(null);
  const loading = canManage ? listLoading : sponsorLoading;
  const loadError = canManage ? listError : sponsorError;
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [view, setView] = usePersistedState("enterprises-list:view", "table");
  const [query, setQuery] = usePersistedState("enterprises-list:query", "");
  const [kindFilter, setKindFilter] = usePersistedState("enterprises-list:kind", ALL);
  const [priorityFilter, setPriorityFilter] = usePersistedState<string[]>(
    "enterprises-list:priority",
    [],
  );
  const [reordering, setReordering] = useState(false);
  // Keep the admin's selection across live refreshes; drop deleted rows (#1012).
  const [syncedData, setSyncedData] = useState(data);
  if (data !== syncedData) {
    setSyncedData(data);
    const remaining = new Set(enterprises.map((e) => String(e.id)));
    setSelectedIds((current) => {
      const next = new Set([...current].filter((id) => remaining.has(id)));
      return next.size === current.size ? current : next;
    });
  }

  const saveEnterprise = useCallback(async (enterprise: Enterprise, patch: EnterprisePatch) => {
    const saved = await api.patch<Enterprise>(`/api/enterprises/${enterprise.id}`, patch);
    const current = peekServerState<{ enterprises: Enterprise[] }>(enterprisesResource.key);
    writeServerState(enterprisesResource.key, {
      enterprises: (current?.enterprises ?? []).map((e) => (e.id === saved.id ? saved : e)),
    });
  }, []);

  const columns = useMemo(() => buildEnterpriseColumns(t, saveEnterprise), [t, saveEnterprise]);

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
        load();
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
      setBulkBusy(true);
      try {
        await api.post("/api/enterprises/visibility", { ids, visible });
        toast.success(
          visible
            ? ids.length === 1
              ? t("madeVisibleEnterpriseOne", { count: ids.length })
              : t("madeVisibleEnterpriseOther", { count: ids.length })
            : ids.length === 1
              ? t("hidEnterpriseOne", { count: ids.length })
              : t("hidEnterpriseOther", { count: ids.length }),
          { compactTitle: t("toastCompanyVisibility") },
        );
        load();
        return true;
      } catch (err) {
        toast.error(
          apiErrorText(err, t, t("couldNotUpdateVisibility")),
          t("toastCompanyVisibility"),
        );
        return false;
      } finally {
        setBulkBusy(false);
      }
    },
    [load, t],
  );
  const bulkVisibility = async (visible: boolean) => {
    if (await setVisibility([...selectedIds].map(Number), visible)) setSelectedIds(new Set());
  };
  const rowVisibility = (enterprise: Enterprise, visible: boolean) =>
    void setVisibility([enterprise.id], visible);

  const isSponsorOnly = !canManage && Boolean(me?.isSponsorRep);
  const sponsorAlive = useRef(true);
  const loadOwnEnterprise = useCallback(() => {
    setSponsorLoading(true);
    setSponsorError(null);
    api
      .get<Enterprise>("/api/enterprises/mine")
      .then((enterprise) => {
        if (sponsorAlive.current) router.replace(`/enterprises/${enterprise.id}`);
      })
      .catch((err) => {
        if (!sponsorAlive.current) return;
        const message = apiErrorText(err, t, t("couldNotLoadYourEnterprise"));
        setSponsorError(message);
        toast.error(message, t("toastDeleteCompany"));
        setSponsorLoading(false);
      });
  }, [router, t]);
  useEffect(() => {
    if (!isSponsorOnly) return;
    sponsorAlive.current = true;
    loadOwnEnterprise();
    return () => {
      sponsorAlive.current = false;
    };
  }, [isSponsorOnly, loadOwnEnterprise]);

  if (!canManage && me?.isSponsorRep && loading) {
    return (
      <PageLayout>
        <PageHeader title={t("myEnterprise")} />
        <DataTable
          columns={columns}
          data={[]}
          getRowId={(e) => String(e.id)}
          loading
          empty={{ title: t("loadingEnterprise") }}
        />
      </PageLayout>
    );
  }

  if (!canManage && me?.isSponsorRep && loadError) {
    return (
      <PageLayout>
        <PageHeader title={t("myEnterprise")} />
        <DataTable
          columns={columns}
          data={[]}
          getRowId={(enterprise) => String(enterprise.id)}
          error={{
            message: loadError,
            onRetry: loadOwnEnterprise,
          }}
        />
      </PageLayout>
    );
  }

  if (!canManage) {
    return <AccessDenied ask={t("sponsorsAccessDeniedDesc")} />;
  }

  const openCreate = () => setCreateOpen(true);

  return (
    <PageLayout>
      {stale && <StaleDataNotice onRetry={() => load()} />}
      <PageHeader
        title={t("enterprises")}
        mobileAction={
          <IconButton label={t("newEnterprise")} onClick={openCreate}>
            <PlusIcon aria-hidden="true" />
          </IconButton>
        }
      />

      <Tabs value={view} onValueChange={setView} className="gap-4">
        <ListToolbar
          scope={
            <TabBar width="content" aria-label={t("enterprises")}>
              <TabsTrigger value="table">{t("viewTable")}</TabsTrigger>
              <TabsTrigger value="priority">{t("viewByPriority")}</TabsTrigger>
            </TabBar>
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
          actions={
            !isMobile && (
              <Button onClick={openCreate}>
                <PlusIcon aria-hidden="true" className="size-4" />
                {t("newEnterprise")}
              </Button>
            )
          }
          feedback={
            <p role="status" className="sr-only">
              {!loading && !loadError && t("tableResultCount", { count: visible.length })}
            </p>
          }
        />

        <TabsContent value={view}>
          {view === "priority" && visible.length > 0 ? (
            <GroupedEnterprises
              enterprises={enterprises}
              visible={visible}
              columns={columns}
              busy={reordering}
              onMove={reorder}
              onVisibility={rowVisibility}
            />
          ) : (
            <DataTable
              grid={ENTERPRISE_GRID}
              tableClassName={ENTERPRISE_TABLE_CLASS}
              columns={columns}
              data={visible}
              getRowId={(e) => String(e.id)}
              stateKey="enterprises-table"
              rowControl={{
                width: EDITABLE_ROW_ACTIONS_WIDTH,
                cell: (e) => <EnterpriseRowActions enterprise={e} onVisibility={rowVisibility} />,
              }}
              renderMobileRow={(e) => (
                <EnterpriseMobileRow enterprise={e} onVisibility={rowVisibility} />
              )}
              loading={loading}
              error={loadError ? { message: loadError, onRetry: () => load() } : undefined}
              filteredEmpty={{ active: hasFilters, onClear: clearFilters }}
              selectable
              selectedIds={selectedIds}
              onSelectionChange={setSelectedIds}
              toolbar={
                selectedIds.size > 0 ? (
                  <>
                    <span className="text-muted-foreground text-sm">
                      {t("selectedCount", { count: selectedIds.size })}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={bulkBusy}
                      onClick={() => bulkVisibility(true)}
                      loading={bulkBusy}
                    >
                      <EyeIcon aria-hidden="true" className="size-4" />
                      {t("makeVisible")}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={bulkBusy}
                      onClick={() => bulkVisibility(false)}
                      loading={bulkBusy}
                    >
                      <EyeSlashIcon aria-hidden="true" className="size-4" />
                      {t("hide")}
                    </Button>
                  </>
                ) : undefined
              }
              empty={{
                title: t("noEnterprisesYetTitle"),
                description: t("createFirstSponsorEnterprise"),
              }}
            />
          )}
        </TabsContent>
      </Tabs>

      <CreateEnterpriseModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={async (created) => {
          setCreateOpen(false);
          load();
          router.push(`/enterprises/${created.id}`);
        }}
      />
    </PageLayout>
  );
}
