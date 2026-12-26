"use client";

// H53

import { auditAbout, auditOwnSlot } from "@hackos/shared/audit-about";
import { AUDIT_AREAS, type AuditArea } from "@hackos/shared/audit-events";
import {
  type AuditNames,
  auditActionLabel,
  auditArea,
  auditRefKey,
} from "@hackos/shared/audit-sentence";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { CalendarBlankIcon } from "@phosphor-icons/react/dist/csr/CalendarBlank";
import { FingerprintIcon } from "@phosphor-icons/react/dist/csr/Fingerprint";
import { LightningIcon } from "@phosphor-icons/react/dist/csr/Lightning";
import { ShieldWarningIcon } from "@phosphor-icons/react/dist/csr/ShieldWarning";
import { SquaresFourIcon } from "@phosphor-icons/react/dist/csr/SquaresFour";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AuditExportButton } from "@/components/audit/audit-export-button";
import { AuditTable } from "@/components/audit/audit-table";
import { AccessDenied } from "@/components/common/access-denied";
import { ContextualError } from "@/components/common/contextual-error";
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
import { apiErrorText } from "@/lib/api-error-text";
import { useAuditReader } from "@/lib/audit-reader";
import { fromDatetimeLocal } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import {
  type AuditFilters,
  type AuditVocabularyEntry,
  notificationsApi,
} from "@/lib/notifications";
import { useCan } from "@/lib/session";

const NO_NAMES: AuditNames = {};
const LIMIT = 50;
const FILTER_DEBOUNCE_MS = 300;

type Period = "" | "1h" | "24h" | "7d" | "30d" | "custom";

const PERIOD_MS: Record<Exclude<Period, "" | "custom">, number> = {
  "1h": 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

/** Rounded to the minute so the query key stays stable. */
function presetStart(period: Exclude<Period, "" | "custom">) {
  const minute = Math.floor(Date.now() / 60_000) * 60_000;
  return new Date(minute - PERIOD_MS[period]).toISOString();
}

interface FilterState {
  search: string;
  /** `entityType:action` pairs that read the same. */
  events: string;
  area: AuditArea | "";
  sensitive: "true" | "";
  entityType: string;
  entityId: string;
  period: Period;
  dateFrom: string;
  dateTo: string;
}

const EMPTY_FILTERS: FilterState = {
  search: "",
  events: "",
  area: "",
  sensitive: "",
  entityType: "",
  entityId: "",
  period: "",
  dateFrom: "",
  dateTo: "",
};

function hasActiveFilters(filters: FilterState) {
  return Boolean(
    filters.search.trim() ||
      filters.events ||
      filters.area ||
      filters.sensitive ||
      filters.entityType ||
      filters.entityId ||
      filters.period,
  );
}

/** H53: the list and its export ask for the same entries. */
function auditFiltersOf(filters: FilterState, requestId: string | null): AuditFilters {
  if (requestId) return { requestId };
  const { period } = filters;
  const custom = period === "custom";
  const dateFrom = custom
    ? fromDatetimeLocal(filters.dateFrom)
    : period
      ? presetStart(period)
      : null;
  return {
    entityType: filters.entityType || undefined,
    entityId: filters.entityId || undefined,
    search: filters.search.trim() || undefined,
    area: filters.area || undefined,
    events: filters.events || undefined,
    sensitive: filters.sensitive || undefined,
    dateFrom: dateFrom ?? undefined,
    dateTo: (custom && fromDatetimeLocal(filters.dateTo)) || undefined,
  };
}

export default function AuditPage() {
  const { t, language } = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestId = searchParams.get("request");
  const canRead = useCan(CAPABILITIES.AUDIT_READ);
  // H53: persisted so filters survive a visit to an entry and back.
  const [filters, setFilters] = usePersistedState("audit-list:filters:v4", EMPTY_FILTERS);
  const debounced = useDebouncedValue(filters, FILTER_DEBOUNCE_MS);
  const [trackedRequest, setTrackedRequest] = useState<string | null>(null);
  const [offset, setOffset] = usePersistedState("audit-list:offset", 0);

  if (requestId !== trackedRequest) {
    setTrackedRequest(requestId);
    setOffset(0);
  }

  // Seeds once and cleans the URL, so removing the chip never fights the link.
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

  // Not on mount: a restored `offset` belongs to the restored filters.
  const [offsetFilters, setOffsetFilters] = useState(debounced);
  if (offsetFilters !== debounced) {
    setOffsetFilters(debounced);
    setOffset(0);
  }

  const {
    data: vocabularyData,
    error: vocabularyError,
    reload: reloadVocabulary,
  } = useServerResource(["audit", "vocabulary"], () => notificationsApi.getAuditActions(), {
    enabled: canRead,
  });
  const vocabulary: AuditVocabularyEntry[] = vocabularyData?.items ?? [];

  const query = { ...auditFiltersOf(debounced, requestId), limit: LIMIT, offset };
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

  const names = page?.names ?? NO_NAMES;
  const { words } = useAuditReader(names);

  if (!canRead) {
    return <AccessDenied ask={t("auditLogAccessDeniedDesc")} />;
  }

  const hasFilters = hasActiveFilters(filters);
  const clearFilters = () => setFilters(EMPTY_FILTERS);

  // Several codes can read the same; they are one choice.
  const eventsByLabel = new Map<string, string[]>();
  for (const { entity_type: type, action } of vocabulary) {
    if (filters.area && auditArea(type) !== filters.area) continue;
    const label = auditActionLabel(type, action, words);
    if (label) eventsByLabel.set(label, [...(eventsByLabel.get(label) ?? []), `${type}:${action}`]);
  }
  const eventOptions = [...eventsByLabel]
    .map(([label, events]) => ({ value: events.join(","), label }))
    .sort((a, b) => a.label.localeCompare(b.label, language));
  // The one thing the list is narrowed to, named as its entries name it.
  const [narrowed] = items;
  const ownSlot = narrowed && auditOwnSlot(narrowed.entity_type);
  const ownRef = ownSlot && auditAbout(narrowed)[ownSlot];
  const narrowedName = (ownRef && names[auditRefKey(ownRef)]?.name) || t("auditOneThing");

  const filterDefinitions: FilterDefinition[] = [
    {
      id: "area",
      label: t("auditArea"),
      icon: SquaresFourIcon,
      type: "single",
      value: filters.area,
      resetValue: "",
      // An action belongs to one area.
      onChange: (area) =>
        setFilters((f) => ({ ...f, area: area as FilterState["area"], events: "" })),
      options: AUDIT_AREAS.map((area) => ({ value: area, label: words.areas[area] })),
    },
    {
      id: "events",
      label: t("colAction"),
      icon: LightningIcon,
      type: "single",
      value: filters.events,
      resetValue: "",
      onChange: (events) => setFilters((f) => ({ ...f, events })),
      options: eventOptions,
    },
    {
      id: "sensitive",
      label: t("auditShow"),
      icon: ShieldWarningIcon,
      type: "single",
      value: filters.sensitive,
      resetValue: "",
      onChange: (sensitive) =>
        setFilters((f) => ({ ...f, sensitive: sensitive as FilterState["sensitive"] })),
      options: [{ value: "true", label: t("auditSensitive") }],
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
            onChange: (entityId: string) => setFilters((f) => ({ ...f, entityId, entityType: "" })),
            options: [{ value: filters.entityId, label: narrowedName }],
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
      <PageHeader
        title={t("auditLog")}
        secondaryActions={
          <AuditExportButton
            filters={() => auditFiltersOf(filters, requestId)}
            disabled={total === 0}
          />
        }
      />

      {vocabularyError != null && (
        <ContextualError
          message={apiErrorText(vocabularyError, t, t("couldNotLoadAuditLog"))}
          error={vocabularyError}
          onRetry={reloadVocabulary}
        />
      )}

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
            id: "audit-search",
            label: t("auditSearch"),
            placeholder: t("auditSearch"),
            value: filters.search,
            onValueChange: (search) => setFilters((f) => ({ ...f, search })),
          }}
          filters={filterDefinitions}
          feedback={
            filters.period === "custom" && (
              <div className="grid min-w-0 gap-3 sm:flex sm:flex-wrap sm:items-end">
                <div className="min-w-0 space-y-1">
                  <Label htmlFor="audit-from" className="text-muted-foreground type-label">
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
                  <Label htmlFor="audit-to" className="text-muted-foreground type-label">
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
        names={names}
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
          art: "clock",
        }}
        filteredEmpty={{ active: hasFilters, onClear: clearFilters }}
      />
    </PageLayout>
  );
}
