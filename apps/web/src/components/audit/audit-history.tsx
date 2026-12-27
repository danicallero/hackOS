"use client";

// H53: what happened to one thing, at the end of its own page.

import type { AuditHistoryKind } from "@hackos/shared/audit-about";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { useState } from "react";
import { AuditTable } from "@/components/audit/audit-table";
import { Disclosure } from "@/components/common/disclosure-button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useLocale } from "@/lib/i18n";
import { notificationsApi } from "@/lib/notifications";
import { useCan } from "@/lib/session";

const LIMIT = 10;

type AuditHistoryProps = { className?: string } & (
  | { kind: Exclude<AuditHistoryKind, "settings">; id: number }
  | { kind: "settings"; id?: undefined }
);

/** Folded, and asked for only when it opens. Nothing for who cannot read the audit log. */
export function AuditHistory({ kind, id, className }: AuditHistoryProps) {
  const { t } = useLocale();
  if (!useCan(CAPABILITIES.AUDIT_READ)) return null;
  const about = id === undefined ? kind : `${kind}:${id}`;
  return (
    <Disclosure key={about} label={t("auditHistory")} className={className}>
      <HistoryEntries about={about} />
    </Disclosure>
  );
}

function HistoryEntries({ about }: { about: string }) {
  const { t } = useLocale();
  const [offset, setOffset] = useState(0);
  const query = { about, limit: LIMIT, offset };
  const { data, error, loading, refetch } = useLiveQuery(
    () => notificationsApi.queryAudit(query),
    domainScope(SSE_TOPICS.AUDIT),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["audit", "history", query] },
  );
  return (
    <AuditTable
      items={data?.items ?? []}
      names={data?.names}
      total={data?.total ?? 0}
      offset={offset}
      limit={LIMIT}
      onOffsetChange={setOffset}
      showArea={false}
      loading={loading && data === null}
      error={error}
      onRetry={refetch}
      empty={{ title: t("noAuditEntriesYet"), art: "clock" }}
    />
  );
}
