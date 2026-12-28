"use client";

// H11-H14: access to this list does not imply builder permission.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import Link from "next/link";
import { ApplicationExportPanel } from "@/components/applications/application-export-panel";
import { type Column, DataTable, ROW_META } from "@/components/common/data-table";
import { MobileFacts } from "@/components/common/mobile-row";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { StatusBadge } from "@/components/common/status-badge";
import { IconButton } from "@/components/ui/icon-button";
import { LinkButton, LinkIconButton } from "@/components/ui/link-button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type ApplicationForm, grantedRoleNameLabel, windowState } from "@/lib/applications";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { applicationsResource, fetchListResource } from "@/lib/list-resources";
import { useCan } from "@/lib/session";

export default function ApplicationsPage() {
  const { t, language } = useLocale();
  const isMobile = useIsMobile();
  const canManage = useCan(CAPABILITIES.APPLICATIONS_MANAGE);
  const canExport = useCan(CAPABILITIES.EXPORTS_RUN);
  // A failed background refetch keeps the list (#1012).
  const { data, error, loading, stale, staleError, refetch } = useLiveQuery(
    (signal) =>
      fetchListResource<{ applications: ApplicationForm[] }>(applicationsResource, signal),
    domainScope(SSE_TOPICS.APPLICATIONS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: applicationsResource.key },
  );
  const forms = data?.applications ?? [];
  const loadError =
    error && (data === null || isNotFoundError(error))
      ? apiErrorText(error, t, t("couldNotLoadApplicationForms"))
      : null;

  const columns: Column<ApplicationForm>[] = [
    {
      id: "name",
      header: t("colForm"),
      sortValue: (f) => f.name.toLowerCase(),
      cell: (f) => (
        <div className="space-y-0.5">
          <div className="type-row-title">{f.name}</div>
          <div {...ROW_META}>
            {f.template.length === 1
              ? t("questionCountOne", { count: f.template.length })
              : t("questionCountOther", { count: f.template.length })}
          </div>
        </div>
      ),
    },
    {
      id: "type",
      header: t("colGrantedRole"),
      sortValue: (f) => grantedRoleNameLabel(f.granted_role_name, t),
      attribute: (f) => f.granted_role_name,
      cell: (f) => <span className="text-sm">{grantedRoleNameLabel(f.granted_role_name, t)}</span>,
    },
    {
      id: "status",
      header: t("colWindow"),
      cell: (f) => {
        const w = windowState(f, t);
        return w.exception ? (
          <StatusBadge tone={w.tone}>{w.label}</StatusBadge>
        ) : (
          <span className="text-sm">{w.label}</span>
        );
      },
    },
    {
      id: "opens",
      header: t("colOpens"),
      sortValue: (f) => f.open_at ?? "",
      attribute: (f) => f.open_at,
      cell: (f) => (
        <span className="text-muted-foreground text-sm">
          {formatEventDate(f.open_at, language, "dateTime")}
        </span>
      ),
    },
    {
      id: "closes",
      header: t("colCloses"),
      sortValue: (f) => f.close_at ?? "",
      attribute: (f) => f.close_at,
      cell: (f) => (
        <span className="text-muted-foreground text-sm">
          {formatEventDate(f.close_at, language, "dateTime")}
        </span>
      ),
    },
    {
      id: "capacity",
      header: t("colQuota"),
      align: "right",
      sortValue: (f) => f.capacity ?? Number.MAX_SAFE_INTEGER,
      cell: (f) => (
        <span className="text-sm">{f.capacity != null ? f.capacity : t("unlimitedDash")}</span>
      ),
    },
  ];

  return (
    // docs/design/ui-standard.md §1, T1s: a handful of forms reads as a short list, with no search.
    <PageLayout width="workspace">
      {stale && <StaleDataNotice error={staleError} onRetry={() => refetch()} />}
      <PageHeader
        title={t("applications")}
        secondaryActions={
          canExport ? (
            <ApplicationExportPanel
              trigger={({ exporting }) => (
                <IconButton
                  variant="outline"
                  size={isMobile ? "icon" : "default"}
                  label={t("exportApplicationData")}
                  loading={exporting}
                >
                  <DownloadSimpleIcon aria-hidden="true" />
                  {!isMobile && t("exportApplicationData")}
                </IconButton>
              )}
            />
          ) : undefined
        }
        primaryAction={
          canManage ? (
            <LinkIconButton
              size={isMobile ? "icon" : "default"}
              label={t("newForm")}
              href="/applications/new"
            >
              <PlusIcon aria-hidden="true" />
              {!isMobile && t("newForm")}
            </LinkIconButton>
          ) : undefined
        }
      />

      <div className="space-y-4">
        <DataTable
          label={t("applications")}
          columns={columns}
          data={forms}
          hideConstantColumns
          getRowId={(f) => String(f.id)}
          stateKey="applications-list"
          skeletonMeta
          loading={loading}
          error={
            loadError
              ? { title: t("couldNotLoadApplicationForms"), cause: error, onRetry: () => refetch() }
              : undefined
          }
          getRowHref={(f) => `/applications/${f.id}`}
          renderMobileRow={(form) => {
            const status = windowState(form, t);
            return (
              <div className="list-row">
                <Link
                  href={`/applications/${form.id}`}
                  className="row-target block min-w-0 space-y-(--space-related) py-3"
                >
                  <span className="block type-subheading wrap-anywhere">{form.name}</span>
                  {status.exception ? (
                    <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                  ) : (
                    <span className="block text-sm">{status.label}</span>
                  )}
                  <p className="text-sm text-muted-foreground wrap-anywhere">
                    {[
                      grantedRoleNameLabel(form.granted_role_name, t),
                      t(form.template.length === 1 ? "questionCountOne" : "questionCountOther", {
                        count: form.template.length,
                      }),
                    ].join(", ")}
                  </p>
                  <MobileFacts
                    items={[
                      ...(form.open_at
                        ? [
                            {
                              id: "opens",
                              label: t("colOpens"),
                              value: formatEventDate(form.open_at, language, "dateTime"),
                            },
                          ]
                        : []),
                      ...(form.close_at
                        ? [
                            {
                              id: "closes",
                              label: t("colCloses"),
                              value: formatEventDate(form.close_at, language, "dateTime"),
                            },
                          ]
                        : []),
                      {
                        id: "quota",
                        label: t("colQuota"),
                        value: form.capacity ?? t("unlimitedDash"),
                      },
                    ]}
                  />
                </Link>
              </div>
            );
          }}
          empty={{
            title: t("noApplicationFormsYet"),
            art: "list",
            action: canManage ? (
              <LinkButton variant="outline" href="/applications/new">
                <PlusIcon aria-hidden="true" />
                {t("newForm")}
              </LinkButton>
            ) : undefined,
          }}
        />
      </div>
    </PageLayout>
  );
}
