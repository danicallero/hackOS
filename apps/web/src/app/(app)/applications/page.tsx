"use client";

// Application forms directory (H11-H14): manage, review, and decision holders
// share the protected list. Only applications:manage can create a form or
// reach the builder controls on its detail page.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import Link from "next/link";
import { ApplicationExportPanel } from "@/components/applications/application-export-panel";
import { type Column, DataTable } from "@/components/common/data-table";
import { IconButton } from "@/components/common/icon-button";
import { ListToolbar } from "@/components/common/list-toolbar";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { useListSearch } from "@/hooks/use-list-search";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type ApplicationForm, grantedRoleNameLabel, windowState } from "@/lib/applications";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { applicationsResource, fetchListResource } from "@/lib/list-resources";
import { matchesSearch } from "@/lib/search-text";
import { useCan } from "@/lib/session";

export default function ApplicationsPage() {
  const { t, language } = useLocale();
  const isMobile = useIsMobile();
  const search = useListSearch();
  const canManage = useCan(CAPABILITIES.APPLICATIONS_MANAGE);
  const canExport = useCan(CAPABILITIES.EXPORTS_RUN);
  // Soft, in-place refresh when another admin creates/edits a form elsewhere.
  // The API admits manage, review, and decide holders; it never infers builder
  // permission merely from access to this directory. A failed background
  // refetch keeps the list (#1012).
  const { data, error, loading, stale, refetch } = useLiveQuery(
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
          <div className="font-medium">{f.name}</div>
          <div className="text-muted-foreground text-xs">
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
      cell: (f) => <span className="text-sm">{grantedRoleNameLabel(f.granted_role_name, t)}</span>,
    },
    {
      id: "status",
      header: t("colWindow"),
      cell: (f) => {
        const w = windowState(f, t);
        return <StatusBadge tone={w.tone}>{w.label}</StatusBadge>;
      },
    },
    {
      id: "opens",
      header: t("colOpens"),
      sortValue: (f) => f.open_at ?? "",
      cell: (f) => (
        <span className="text-muted-foreground text-sm">
          {formatEventDate(f.open_at, language, "dateTime") || "—"}
        </span>
      ),
    },
    {
      id: "closes",
      header: t("colCloses"),
      sortValue: (f) => f.close_at ?? "",
      cell: (f) => (
        <span className="text-muted-foreground text-sm">
          {formatEventDate(f.close_at, language, "dateTime") || "—"}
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
    <PageLayout>
      {stale && <StaleDataNotice onRetry={() => refetch()} />}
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
            <IconButton asChild size={isMobile ? "icon" : "default"} label={t("newForm")}>
              <Link href="/applications/new">
                <PlusIcon aria-hidden="true" />
                {!isMobile && t("newForm")}
              </Link>
            </IconButton>
          ) : undefined
        }
      />

      <div className="space-y-4">
        <ListToolbar
          search={{
            label: t("searchFormsPlaceholder"),
            value: search.value,
            onValueChange: search.setValue,
          }}
        />
        <DataTable
          columns={columns}
          data={forms.filter((f) =>
            matchesSearch(
              `${f.name} ${grantedRoleNameLabel(f.granted_role_name, t)}`,
              search.query,
            ),
          )}
          getRowId={(f) => String(f.id)}
          stateKey="applications-list"
          loading={loading}
          error={loadError ? { message: loadError, onRetry: () => refetch() } : undefined}
          getRowHref={(f) => `/applications/${f.id}`}
          getRowLabel={(f) => f.name}
          renderMobileRow={(form) => {
            const status = windowState(form, t);
            return (
              <Link
                href={`/applications/${form.id}`}
                className="button-interaction block min-w-0 space-y-1.5 rounded px-2 py-3"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="font-semibold wrap-anywhere">{form.name}</span>
                  <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                </div>
                <p className="text-sm text-muted-foreground wrap-anywhere">
                  {[
                    grantedRoleNameLabel(form.granted_role_name, t),
                    t(form.template.length === 1 ? "questionCountOne" : "questionCountOther", {
                      count: form.template.length,
                    }),
                  ].join(" · ")}
                </p>
                <dl className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                  {form.open_at && (
                    <div className="flex flex-wrap gap-x-1">
                      <dt className="text-muted-foreground">{t("colOpens")}</dt>
                      <dd>{formatEventDate(form.open_at, language, "dateTime")}</dd>
                    </div>
                  )}
                  {form.close_at && (
                    <div className="flex flex-wrap gap-x-1">
                      <dt className="text-muted-foreground">{t("colCloses")}</dt>
                      <dd>{formatEventDate(form.close_at, language, "dateTime")}</dd>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-x-1">
                    <dt className="text-muted-foreground">{t("colQuota")}</dt>
                    <dd>{form.capacity ?? t("unlimitedDash")}</dd>
                  </div>
                </dl>
              </Link>
            );
          }}
          filteredEmpty={{ active: Boolean(search.query), onClear: () => search.setValue("") }}
          empty={{
            title: t("noApplicationFormsYet"),
            description: canManage ? t("createFirstFormDesc") : t("formsWillAppear"),
            action: canManage ? (
              <Button asChild>
                <Link href="/applications/new">
                  <PlusIcon aria-hidden="true" />
                  {t("newForm")}
                </Link>
              </Button>
            ) : undefined,
          }}
        />
      </div>
    </PageLayout>
  );
}
