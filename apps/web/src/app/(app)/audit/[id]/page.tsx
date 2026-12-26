"use client";

// H53: a route of its own so an entry can be linked and shared.

import {
  type AuditNames,
  type AuditReader,
  auditFullSentence,
  auditGivenReason,
  auditSentence,
  auditSentenceText,
  isAuditUnchanged,
} from "@hackos/shared/audit-sentence";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { AuditChanges } from "@/components/audit/audit-changes";
import { AuditSentence } from "@/components/audit/audit-sentence";
import { AccessDenied } from "@/components/common/access-denied";
import { BackLink } from "@/components/common/back-link";
import { CopyValue } from "@/components/common/copy-value";
import { Disclosure } from "@/components/common/disclosure-button";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { PageState } from "@/components/common/page-state";
import { Property, PropertyList } from "@/components/common/property-list";
import { KeyFacts } from "@/components/common/record-layout";
import { SkeletonRecord } from "@/components/common/skeletons";
import { useNow } from "@/hooks/use-now";
import { useServerResource } from "@/hooks/use-server-resource";
import { isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useAuditHref, useAuditReader } from "@/lib/audit-reader";
import { formatEventDate } from "@/lib/datetime";
import { deviceName } from "@/lib/device-name";
import { useLocale } from "@/lib/i18n";
import { type AuditEntry, type AuditRow, notificationsApi } from "@/lib/notifications";
import { relativeTime } from "@/lib/relative-time";
import { useCan } from "@/lib/session";

/** As many as the API sends with one entry. */
const RELATED_LIMIT = 50;
const NO_NAMES: AuditNames = {};
const COPIED = { title: "toastCopyValue", failure: "couldNotCopyValue" } as const;

function EntryRows({ rows, reader }: { rows: AuditRow[]; reader: AuditReader }) {
  const { language } = useLocale();
  return (
    <RowList>
      {rows.map((row) => (
        <PageRow
          key={row.id}
          href={`/audit/${row.id}`}
          title={auditSentenceText(auditFullSentence(row, reader))}
          subtitle={formatEventDate(row.created_at, language, "dateTime")}
        />
      ))}
    </RowList>
  );
}

/** Everything an investigation needs and nobody else does. */
function TechnicalDetails({ entry }: { entry: AuditEntry }) {
  const { t } = useLocale();
  const stored = JSON.stringify({ before: entry.before, after: entry.after }, null, 2);
  const values: [string, string | null | undefined, ReactNode?][] = [
    [t("ipLabel"), entry.ip],
    [t("auditDevice"), entry.user_agent, deviceName(entry.user_agent) || undefined],
    [t("auditActionCode"), `${entry.entity_type}/${entry.action}`],
    [t("auditThingId"), entry.entity_id],
    [t("auditEntryId"), String(entry.id)],
    [t("auditRequestId"), entry.request_id],
  ];
  return (
    <Disclosure label={t("auditTechnicalDetails")}>
      <div className="space-y-4">
        <PropertyList title={t("auditTechnicalDetails")} fold={false}>
          {values.map(
            ([label, value, reading]) =>
              value && (
                <Property key={label} label={label}>
                  <div className="min-w-0">
                    <CopyValue
                      value={value}
                      label={t("auditCopyValue", { name: label })}
                      messages={COPIED}
                      className="-my-1"
                    >
                      {reading}
                    </CopyValue>
                    {reading && <p className="type-meta wrap-anywhere">{value}</p>}
                  </div>
                </Property>
              ),
          )}
        </PropertyList>
        {(entry.before != null || entry.after != null) && (
          <pre className="bg-muted max-h-96 overflow-auto rounded-control p-(--inset-compact) text-xs">
            {stored}
          </pre>
        )}
      </div>
    </Disclosure>
  );
}

export default function AuditEntryPage() {
  const { t, language } = useLocale();
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const canRead = useCan(CAPABILITIES.AUDIT_READ);
  const valid = Number.isFinite(id);
  const {
    data: entry,
    error,
    loading,
  } = useServerResource(["audit", "entry", id], () => notificationsApi.getAuditEntry(id), {
    enabled: canRead && valid,
  });
  const reader = useAuditReader(entry?.names ?? NO_NAMES);
  const hrefOf = useAuditHref();
  const now = useNow(60_000);

  if (!canRead) return <AccessDenied ask={t("auditLogAccessDeniedDesc")} />;
  if (loading) return <SkeletonRecord />;
  if (!entry) {
    const failed = error && !isNotFoundError(error);
    return (
      <PageState
        art={failed ? "unplugged" : "lost"}
        title={t(failed ? "couldNotLoadAuditLog" : "auditEntryNotFound")}
        description={error ? apiErrorText(error, t, t("couldNotLoadAuditLog")) : undefined}
      />
    );
  }

  const reason = auditGivenReason(entry.reason);
  const initiatorHref =
    entry.initiated_by != null ? hrefOf({ kind: "user", id: String(entry.initiated_by) }) : null;
  const initiator = entry.initiator_name || reader.words.gone.person;
  return (
    <PageLayout width="reading">
      <PageHeader
        context={<BackLink href="/audit" label={t("auditLog")} />}
        title={auditSentenceText(auditFullSentence(entry, reader))}
        tabTitle={auditSentenceText(auditSentence(entry, reader))}
        richTitle={<AuditSentence row={entry} reader={reader} />}
        meta={
          <KeyFacts>
            <time key="when" dateTime={entry.created_at}>
              {formatEventDate(entry.created_at, language, "dateTime")}
            </time>
            <span key="ago">{relativeTime(entry.created_at, now, language)}</span>
            {entry.last_edited_at && (
              <span key="edited">
                {t("auditLastEdited", {
                  time: formatEventDate(entry.last_edited_at, language, "dateTime"),
                })}
              </span>
            )}
          </KeyFacts>
        }
      />

      {(reason || entry.initiated_by != null) && (
        <PropertyList title={t("auditContextTitle")}>
          {reason && <Property label={t("reasonLabel")}>{reason}</Property>}
          {entry.initiated_by != null && (
            <Property label={t("auditInitiatedBy")}>
              {initiatorHref ? (
                <Link href={initiatorHref} className="underline underline-offset-4">
                  {initiator}
                </Link>
              ) : (
                initiator
              )}
            </Property>
          )}
        </PropertyList>
      )}

      {isAuditUnchanged(entry) && <p className="text-sm">{t("auditNothingChanged")}</p>}
      <AuditChanges row={entry} reader={reader} />

      {entry.related.length > 0 && (
        <PageSection
          prominent
          title={t("auditAlsoInThisAction")}
          action={
            entry.related.length >= RELATED_LIMIT && (
              <Link
                href={`/audit?request=${entry.request_id}`}
                className="text-sm underline underline-offset-4"
              >
                {t("auditViewRelated")}
              </Link>
            )
          }
        >
          <EntryRows rows={entry.related} reader={reader} />
        </PageSection>
      )}

      {entry.nearby.length > 0 && (
        <PageSection
          prominent
          title={t("auditBeforeAndAfter")}
          action={
            <Link
              href={`/audit?entityType=${encodeURIComponent(entry.entity_type)}&entityId=${encodeURIComponent(entry.entity_id)}`}
              className="text-sm underline underline-offset-4"
            >
              {t("auditViewEntityHistory")}
            </Link>
          }
        >
          <EntryRows rows={entry.nearby} reader={reader} />
        </PageSection>
      )}

      <TechnicalDetails entry={entry} />
    </PageLayout>
  );
}
