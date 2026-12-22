"use client";

// H53: a route of its own so an entry can be linked and shared.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AccessDenied } from "@/components/common/access-denied";
import { BackLink } from "@/components/common/back-link";
import { DataTable } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageSection } from "@/components/common/page-section";
import { PageState } from "@/components/common/page-state";
import { SkeletonRecord } from "@/components/common/skeletons";
import { useServerResource } from "@/hooks/use-server-resource";
import { isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { auditChangedFields, auditLastEditedAt, diffAuditSnapshot } from "@/lib/audit-diff";
import {
  entityRef,
  getAuditActorLabel,
  getAuditEntityHref,
  getAuditFieldLabel,
  getAuditSourceLabel,
  getAuditSummary,
  getAuditValueLabel,
} from "@/lib/audit-labels";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { notificationsApi } from "@/lib/notifications";
import { useCan } from "@/lib/session";

export default function AuditEntryPage() {
  const { t, language } = useLocale();
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const canRead = useCan(CAPABILITIES.AUDIT_READ);

  const valid = Number.isFinite(id);
  const {
    data: row,
    error,
    loading,
  } = useServerResource(["audit", "entry", id], () => notificationsApi.getAuditEntry(id), {
    enabled: canRead && valid,
  });

  if (!canRead) {
    return <AccessDenied ask={t("auditLogAccessDeniedDesc")} />;
  }

  if (loading) {
    return <SkeletonRecord />;
  }

  if (!row) {
    return (
      <PageState
        art={error && !isNotFoundError(error) ? "warning" : "lost"}
        title={t(error && !isNotFoundError(error) ? "couldNotLoadAuditLog" : "auditEntryNotFound")}
        description={error ? apiErrorText(error, t, t("couldNotLoadAuditLog")) : undefined}
      />
    );
  }

  const actor = getAuditActorLabel(row, t);
  const entityHref = getAuditEntityHref(row.entity_type, row.entity_id);
  const summary = getAuditSummary(row, actor, t);
  const diff = diffAuditSnapshot(row.before, row.after);
  const changedFields = [
    ...new Set([...(row.changed_fields ?? []), ...auditChangedFields(row.after)]),
  ];
  // Edits to private content leave only the field name; the rest are rows in the table.
  const omittedFields = changedFields.filter(
    (field) => !diff?.some(({ key }) => key === field || key.endsWith(`.${field}`)),
  );
  const lastEditedAt = row.last_edited_at ?? auditLastEditedAt(row.after);
  const hasContext = Boolean(row.reason || row.ip || row.user_agent);

  return (
    <PageLayout width="reading">
      <PageHeader
        context={<BackLink href="/audit" label={t("auditLog")} />}
        title={entityRef(row, t)}
        meta={
          <span className="text-muted-foreground text-xs">
            {formatEventDate(row.created_at, language, "dateTime")}
          </span>
        }
        state={
          row.source ? (
            <span className="text-muted-foreground text-xs capitalize">
              {getAuditSourceLabel(row.source, t)}
            </span>
          ) : undefined
        }
        description={summary}
      />

      <PageSection prominent title={t("colEntity")}>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground text-xs">{t("colEntity")}</dt>
            <dd className="wrap-break-word">
              {entityHref ? (
                <Link href={entityHref} className="hover:underline">
                  {entityRef(row, t)}
                </Link>
              ) : (
                entityRef(row, t)
              )}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">{t("colActor")}</dt>
            <dd className="wrap-break-word">
              {row.actor_id ? (
                <Link href={`/users/${row.actor_id}`} className="hover:underline">
                  {actor}
                </Link>
              ) : (
                actor
              )}
            </dd>
          </div>
          {row.initiated_by && (
            <div>
              <dt className="text-muted-foreground text-xs">{t("auditInitiatedBy")}</dt>
              <dd>
                <Link href={`/users/${row.initiated_by}`} className="hover:underline">
                  {row.initiator_name || `#${row.initiated_by}`}
                </Link>
              </dd>
            </div>
          )}
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground text-xs">{t("auditEntityHistory")}</dt>
            <dd>
              <Link
                href={`/audit?entityType=${encodeURIComponent(row.entity_type)}&entityId=${encodeURIComponent(row.entity_id)}`}
                className="hover:underline"
              >
                {t("auditViewEntityHistory")}
              </Link>
            </dd>
          </div>
          {row.request_id && (
            <div className="sm:col-span-2">
              <dt className="text-muted-foreground text-xs">{t("auditRelatedActions")}</dt>
              <dd>
                <Link href={`/audit?request=${row.request_id}`} className="hover:underline">
                  {t("auditViewRelatedActions")}
                </Link>
              </dd>
            </div>
          )}
        </dl>
      </PageSection>

      {hasContext && (
        <PageSection prominent title={t("auditContextTitle")}>
          <dl className="grid gap-3 sm:grid-cols-3">
            {row.reason && (
              <div>
                <dt className="text-muted-foreground text-xs">{t("reasonLabel")}</dt>
                <dd className="wrap-break-word">{row.reason}</dd>
              </div>
            )}
            {row.ip && (
              <div>
                <dt className="text-muted-foreground text-xs">{t("ipLabel")}</dt>
                <dd className="wrap-break-word">{row.ip}</dd>
              </div>
            )}
            {row.user_agent && (
              <div>
                <dt className="text-muted-foreground text-xs">{t("userAgentLabel")}</dt>
                <dd className="wrap-break-word text-xs">{row.user_agent}</dd>
              </div>
            )}
          </dl>
        </PageSection>
      )}

      {(changedFields.length > 0 || (diff && diff.length > 0)) && (
        <PageSection prominent title={t("auditChangedFieldsTitle")}>
          <div className="space-y-3">
            {omittedFields.length > 0 && (
              <>
                <ul className="list-inside list-disc text-sm">
                  {omittedFields.map((field) => (
                    <li key={field}>
                      {getAuditFieldLabel(
                        row.entity_type === "onboarding_step_state" ? `steps.${field}` : field,
                        t,
                      )}
                    </li>
                  ))}
                </ul>
                <p className="text-muted-foreground text-xs">{t("auditPrivateContentOmitted")}</p>
              </>
            )}
            {lastEditedAt && (
              <p className="text-muted-foreground text-xs">
                {t("auditLastEdited", {
                  time: formatEventDate(lastEditedAt, language, "dateTime"),
                })}
              </p>
            )}
            {diff && diff.length > 0 && (
              <DataTable
                columns={[
                  {
                    id: "field",
                    header: t("auditFieldLabel"),
                    width: "w-48",
                    cell: (d) => getAuditFieldLabel(d.key, t),
                  },
                  {
                    id: "before",
                    header: t("beforeLabel"),
                    cell: (d) => getAuditValueLabel(d.before, d.key, row.entity_type, t, language),
                  },
                  {
                    id: "after",
                    header: t("afterLabel"),
                    cell: (d) => getAuditValueLabel(d.after, d.key, row.entity_type, t, language),
                  },
                ]}
                data={diff}
                getRowId={(d) => d.key}
                empty={{ title: t("auditNoChangeDetails"), art: "history" }}
                renderMobileRow={(d) => (
                  <div className="space-y-1 py-3 text-sm">
                    <p className="font-medium">{getAuditFieldLabel(d.key, t)}</p>
                    <p className="wrap-break-word">
                      <span className="text-muted-foreground">{t("beforeLabel")}: </span>
                      {getAuditValueLabel(d.before, d.key, row.entity_type, t, language)}
                    </p>
                    <p className="wrap-break-word">
                      <span className="text-muted-foreground">{t("afterLabel")}: </span>
                      {getAuditValueLabel(d.after, d.key, row.entity_type, t, language)}
                    </p>
                  </div>
                )}
              />
            )}
          </div>
        </PageSection>
      )}
      {diff?.length === 0 && changedFields.length === 0 && (
        <EmptyState art="history" inline title={t("auditNoChangeDetails")} />
      )}

      {!diff && (row.before != null || row.after != null) && (
        <PageSection prominent title={t("auditChangedFieldsTitle")}>
          <div className="grid gap-3 sm:grid-cols-2">
            {row.before != null && (
              <div className="space-y-1">
                <p className="text-muted-foreground text-xs">{t("beforeLabel")}</p>
                <pre className="bg-muted max-h-64 overflow-auto rounded-control p-3 text-xs">
                  {JSON.stringify(row.before, null, 2)}
                </pre>
              </div>
            )}
            {row.after != null && (
              <div className="space-y-1">
                <p className="text-muted-foreground text-xs">{t("afterLabel")}</p>
                <pre className="bg-muted max-h-64 overflow-auto rounded-control p-3 text-xs">
                  {JSON.stringify(row.after, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </PageSection>
      )}
    </PageLayout>
  );
}
