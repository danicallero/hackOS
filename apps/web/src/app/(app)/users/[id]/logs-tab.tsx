"use client";

// H53: a person's audit trail, about them (their application, roles, badge,
// passes, certificates, profile) and by them, in the global log's table.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { ArrowsLeftRightIcon } from "@phosphor-icons/react/dist/csr/ArrowsLeftRight";
import { useState } from "react";
import { AuditTable } from "@/components/audit/audit-table";
import { EmptyState } from "@/components/common/empty-state";
import type { FilterDefinition } from "@/components/common/filter-menu";
import { ListToolbar } from "@/components/common/list-toolbar";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useLocale } from "@/lib/i18n";
import { notificationsApi } from "@/lib/notifications";
import { useCan } from "@/lib/session";

export interface ActivityPass {
  id: number;
  activityName: string;
  category: string;
  loggedAt: string;
}
export interface UserActivity {
  passes: ActivityPass[];
}

const LIMIT = 50;
const SEARCH_DEBOUNCE_MS = 300;

type Relation = "" | "about" | "by";

export function LogsTab({ userId }: { userId: number }) {
  const { t } = useLocale();
  const canAudit = useCan(CAPABILITIES.AUDIT_READ);
  const [relation, setRelation] = useState<Relation>("");
  const [actorQuery, setActorQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const debouncedActor = useDebouncedValue(actorQuery, SEARCH_DEBOUNCE_MS);

  const query = {
    userId: relation === "" ? userId : undefined,
    subjectUserId: relation === "about" ? userId : undefined,
    actorId: relation === "by" ? userId : undefined,
    actorQuery: debouncedActor.trim() || undefined,
    limit: LIMIT,
    offset,
  };
  const { data, error, loading, refetch } = useLiveQuery(
    () => notificationsApi.queryAudit(query),
    domainScope(SSE_TOPICS.AUDIT),
    [EVENTS.DOMAIN_CHANGED],
    { enabled: canAudit, resourceKey: ["user", userId, "audit", query] },
  );

  if (!canAudit) {
    return (
      <EmptyState
        art="stop"
        title={t("auditLogUnavailableTitle")}
        description={t("needAuditReadCap")}
      />
    );
  }

  const filtered = Boolean(relation || actorQuery.trim());
  const filters: FilterDefinition[] = [
    {
      id: "relation",
      label: t("auditRelation"),
      icon: ArrowsLeftRightIcon,
      type: "single",
      value: relation,
      resetValue: "",
      onChange: (value) => {
        setRelation(value as Relation);
        setOffset(0);
      },
      options: [
        { value: "about", label: t("auditAboutPerson") },
        { value: "by", label: t("auditByPerson") },
      ],
    },
  ];

  return (
    <div className="space-y-4">
      <ListToolbar
        search={{
          id: "user-audit-actor",
          label: t("auditSearchActor"),
          placeholder: t("auditSearchActor"),
          value: actorQuery,
          onValueChange: (value) => {
            setActorQuery(value);
            setOffset(0);
          },
        }}
        filters={filters}
      />
      <AuditTable
        items={data?.items ?? []}
        total={data?.total ?? 0}
        offset={offset}
        limit={LIMIT}
        onOffsetChange={setOffset}
        stateKey="user-audit"
        loading={loading && data === null}
        error={error}
        onRetry={refetch}
        empty={{
          title: t("noAuditEntriesYet"),
          art: "history",
          description: filtered ? t("noEntriesMatchFilters") : undefined,
        }}
        filteredEmpty={{
          active: filtered,
          onClear: () => {
            setRelation("");
            setActorQuery("");
            setOffset(0);
          },
        }}
      />
    </div>
  );
}
