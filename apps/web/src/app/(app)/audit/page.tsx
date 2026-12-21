"use client";

// H53 global audit log: searchable, paginated read view over audit_log,
// filterable by actor search plus one Filters menu (action, entity type,
// entity, period) whose chips each remove a single filter. A person's trail
// (users/[id]/logs-tab.tsx) is the scoped drill-down; this page is the full,
// unscoped query surface.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { CalendarBlankIcon } from "@phosphor-icons/react/dist/csr/CalendarBlank";
import { CubeIcon } from "@phosphor-icons/react/dist/csr/Cube";
import { FingerprintIcon } from "@phosphor-icons/react/dist/csr/Fingerprint";
import { LightningIcon } from "@phosphor-icons/react/dist/csr/Lightning";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AuditTable } from "@/components/audit/audit-table";
import { AccessDenied } from "@/components/common/access-denied";
import { DateTimeInput } from "@/components/common/datetime-input";
import type { FilterDefinition } from "@/components/common/filter-menu";
import { ListToolbar } from "@/components/common/list-toolbar";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { Label } from "@/components/ui/label";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useLiveQuery } from "@/hooks/use-live-query";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { useServerResource } from "@/hooks/use-server-resource";
import { getActionLabel, getAuditEntityLabel } from "@/lib/audit-labels";
import { fromDatetimeLocal } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { type AuditVocabularyEntry, notificationsApi } from "@/lib/notifications";
import { useCan } from "@/lib/session";

const LIMIT = 50;
const FILTER_DEBOUNCE_MS = 300;

type Period = "" | "1h" | "24h" | "7d" | "30d" | "custom";

const PERIOD_MS: Record<Exclude<Period, "" | "custom">, number> = {
  "1h": 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

/** Preset start measured from now, rounded to the minute so the query key stays stable. */
function presetStart(period: Exclude<Period, "" | "custom">) {
  const minute = Math.floor(Date.now() / 60_000) * 60_000;
  return new Date(minute - PERIOD_MS[period]).toISOString();
}

interface FilterState {
  actorQuery: string;
  action: string;
  entityType: string;
  entityId: string;
  period: Period;
  /** datetime-local wall-clock values for the custom period. */
  dateFrom: string;
  dateTo: string;
}

const EMPTY_FILTERS: FilterState = {
  actorQuery: "",
  action: "",
  entityType: "",
  entityId: "",
  period: "",
  dateFrom: "",
  dateTo: "",
};

function hasActiveFilters(filters: FilterState) {
  return Boolean(
    filters.actorQuery.trim() ||
      filters.action ||
      filters.entityType ||
      filters.entityId ||
      filters.period,
  );
}

export default function AuditPage() {
  const { t, language } = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestId = searchParams.get("request");
  const canRead = useCan(CAPABILITIES.AUDIT_READ);
  // H53: every filter is one chip with its own remove action; the persisted
  // copy only keeps them across visits to an entry and back.
  const [filters, setFilters] = usePersistedState("audit-list:filters:v2", EMPTY_FILTERS);
  const debounced = useDebouncedValue(filters, FILTER_DEBOUNCE_MS);
  const [trackedRequest, setTrackedRequest] = useState<string | null>(null);
  const [offset, setOffset] = usePersistedState("audit-list:offset", 0);

  if (requestId !== trackedRequest) {
    setTrackedRequest(requestId);
    setOffset(0);
  }

  // An entity-history link (/audit?entityType=…&entityId=…) seeds the filters
  // once and leaves a clean URL, so removing the chip never fights the link.
  const linkedEntityType = searchParams.get("entityType");
  const linkedEntityId = searchParams.get("entityId");
  useEffect(() => {
    if (!linkedEntityType && !linkedEntityId) return;
    setFilters({
      ...EMPTY_FILTERS,
      entityType: linkedEntityType ?? "",
      entityId: linkedEntityId ?? "",
    });
    router.replace("/audit", { scroll: false });
  }, [linkedEntityType, linkedEntityId, router, setFilters]);

  // Back to page 1 when the debounced filters change, but not on mount, where
  // `filters` may be a restored value and `offset` was restored alongside it.
  const [offsetFilters, setOffsetFilters] = useState(debounced);
  if (offsetFilters !== debounced) {
    setOffsetFilters(debounced);
    setOffset(0);
  }

  // The {action, entityType} vocabulary actually present in audit_log backs
  // the filter menu; a failed read only leaves those two filters empty.
  const { data: vocabularyData } = useServerResource(
    ["audit", "vocabulary"],
    () => notificationsApi.getAuditActions(),
    { enabled: canRead },
  );
  const vocabulary: AuditVocabularyEntry[] = vocabularyData?.items ?? [];

  const dateFrom =
    debounced.period === "custom"
      ? fromDatetimeLocal(debounced.dateFrom)
      : debounced.period
        ? presetStart(debounced.period)
        : null;
  const dateTo = debounced.period === "custom" ? fromDatetimeLocal(debounced.dateTo) : null;

  // Audit entries come from every sensitive mutation (H53), so this stays on
  // the audit-scoped stream.
  const query = {
    requestId: requestId ?? undefined,
    entityType: requestId ? undefined : debounced.entityType || undefined,
    entityId: requestId ? undefined : debounced.entityId || undefined,
    actorQuery: requestId ? undefined : debounced.actorQuery.trim() || undefined,
    action: requestId ? undefined : debounced.action || undefined,
    dateFrom: requestId ? undefined : (dateFrom ?? undefined),
    dateTo: requestId ? undefined : (dateTo ?? undefined),
    limit: LIMIT,
    offset,
  };
  const {
    data: page,
    error,
    loading,
    refetch,
  } = useLiveQuery(
    () => notificationsApi.queryAudit(query),
    domainScope(SSE_TOPICS.AUDIT),
    [EVENTS.DOMAIN_CHANGED],
    { enabled: canRead, resourceKey: ["audit", "query", query] },
  );
  const items = page?.items ?? [];
  const total = page?.total ?? 0;

  if (!canRead) {
    return <AccessDenied ask={t("auditLogAccessDeniedDesc")} />;
  }

  const hasFilters = hasActiveFilters(filters);
  const clearFilters = () => setFilters(EMPTY_FILTERS);

  const actionOptions = Array.from(new Set(vocabulary.map((v) => v.action)))
    .map((action) => ({ value: action, label: getActionLabel(action, t) }))
    .sort((a, b) => a.label.localeCompare(b.label, language));
  const entityTypeOptions = Array.from(new Set(vocabulary.map((v) => v.entity_type)))
    .map((entityType) => ({ value: entityType, label: getAuditEntityLabel(entityType, t) }))
    .sort((a, b) => a.label.localeCompare(b.label, language));

  const filterDefinitions: FilterDefinition[] = [
    {
      id: "action",
      label: t("colAction"),
      icon: LightningIcon,
      type: "single",
      value: filters.action,
      resetValue: "",
      onChange: (action) => setFilters((f) => ({ ...f, action })),
      options: actionOptions,
    },
    {
      id: "entityType",
      label: t("entityTypeLabel"),
      icon: CubeIcon,
      type: "single",
      value: filters.entityType,
      resetValue: "",
      // A specific entity only makes sense within its own type.
      onChange: (entityType) => setFilters((f) => ({ ...f, entityType, entityId: "" })),
      options: entityTypeOptions,
    },
    ...(filters.entityId
      ? [
          {
            id: "entityId",
            label: t("colEntity"),
            icon: FingerprintIcon,
            type: "single" as const,
            value: filters.entityId,
            resetValue: "",
            onChange: (entityId: string) => setFilters((f) => ({ ...f, entityId })),
            options: [
              {
                value: filters.entityId,
                label:
                  items.find((r) => r.entity_id === filters.entityId && r.entity_label)
                    ?.entity_label ?? `#${filters.entityId}`,
              },
            ],
          },
        ]
      : []),
    {
      id: "period",
      label: t("auditPeriodLabel"),
      icon: CalendarBlankIcon,
      type: "single",
      value: filters.period,
      resetValue: "",
      onChange: (value) => {
        const period = value as Period;
        setFilters((f) => ({
          ...f,
          period,
          dateFrom: period === "custom" ? f.dateFrom : "",
          dateTo: period === "custom" ? f.dateTo : "",
        }));
      },
      options: [
        { value: "1h", label: t("auditPeriodLastHour") },
        { value: "24h", label: t("auditPeriodLast24Hours") },
        { value: "7d", label: t("auditPeriodLast7Days") },
        { value: "30d", label: t("auditPeriodLast30Days") },
        { value: "custom", label: t("custom") },
      ],
    },
  ];

  return (
    <PageLayout width="workspace">
      <PageHeader title={t("auditLog")} />

      {requestId ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">{t("auditRelatedActions")}</p>
          <Link href="/audit" className="text-sm hover:underline">
            {t("auditAllActions")}
          </Link>
        </div>
      ) : (
        <ListToolbar
          search={{
            id: "audit-actor",
            label: t("auditSearchActor"),
            placeholder: t("auditSearchActor"),
            value: filters.actorQuery,
            onValueChange: (actorQuery) => setFilters((f) => ({ ...f, actorQuery })),
          }}
          filters={filterDefinitions}
          feedback={
            filters.period === "custom" && (
              <div className="grid min-w-0 gap-3 sm:flex sm:flex-wrap sm:items-end">
                <div className="min-w-0 space-y-1">
                  <Label htmlFor="audit-from" className="text-muted-foreground text-xs">
                    {t("fromLabel")}
                  </Label>
                  <DateTimeInput
                    id="audit-from"
                    value={filters.dateFrom}
                    onChange={(dateFrom) => setFilters((f) => ({ ...f, dateFrom }))}
                    className="w-full sm:w-auto"
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <Label htmlFor="audit-to" className="text-muted-foreground text-xs">
                    {t("toLabel")}
                  </Label>
                  <DateTimeInput
                    id="audit-to"
                    value={filters.dateTo}
                    onChange={(dateTo) => setFilters((f) => ({ ...f, dateTo }))}
                    className="w-full sm:w-auto"
                  />
                </div>
              </div>
            )
          }
        />
      )}

      <AuditTable
        items={items}
        total={total}
        offset={offset}
        limit={LIMIT}
        onOffsetChange={setOffset}
        stateKey="audit-list"
        loading={loading && page === null}
        error={error}
        onRetry={refetch}
        empty={{
          title: t("noAuditEntriesTitle"),
          art: "history",
          description: hasFilters ? t("noEntriesMatchFilters") : t("sensitiveActionsAppearDesc"),
        }}
        filteredEmpty={{ active: hasFilters, onClear: clearFilters }}
      />
    </PageLayout>
  );
}
