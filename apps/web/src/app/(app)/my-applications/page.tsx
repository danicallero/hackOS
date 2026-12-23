"use client";

// H12, H14: every user; no capability gate.

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { RowActions } from "@/components/common/row-actions";
import { SkeletonRegion, SkeletonRows, SkeletonSection } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { applicationStatusTone } from "@/lib/application-workflow";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { type MyResponseSummary, type PublicForm, statusLabel } from "@/lib/my-applications";
import { fetchPublicApplications, PUBLIC_APPLICATIONS_KEY } from "@/lib/public-content";
import { metaLine } from "@/lib/utils";

export default function MyApplicationsPage() {
  const { t, language } = useLocale();
  const mine = useLiveQuery(
    (signal) => api.get<{ responses: MyResponseSummary[] }>("/api/me/applications", { signal }),
    domainScope(SSE_TOPICS.APPLICATIONS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["me-applications"] },
  );
  const open = useLiveQuery(
    fetchPublicApplications<PublicForm>,
    domainScope(SSE_TOPICS.APPLICATIONS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: PUBLIC_APPLICATIONS_KEY },
  );
  const responses = mine.data?.responses ?? [];
  const forms = open.data?.applications ?? [];
  const loading = (mine.loading && !mine.data) || (open.loading && !open.data);
  const [deleting, setDeleting] = useState(false);
  const [draftToDelete, setDraftToDelete] = useState<MyResponseSummary | null>(null);
  const [deleteError, setDeleteError] = useState<unknown>(null);

  async function deleteDraft() {
    if (!draftToDelete || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.delete(`/api/applications/${draftToDelete.application_id}/response`);
      mine.refetch();
      setDraftToDelete(null);
    } catch (error) {
      setDeleteError(error);
    } finally {
      setDeleting(false);
    }
  }

  const applied = new Set(responses.map((r) => r.application_id));
  const openToApply = forms.filter((f) => !applied.has(f.id));
  const closedForms = (open.data?.closed ?? []).filter((f) => !applied.has(f.id));
  // With one "⋯" on the page, every row keeps its place, so the statuses stay in one column.
  const actionSpace = responses.some((r) => r.can_delete_draft) && (
    <span aria-hidden="true" className="size-control-xs" />
  );
  const formCount = openToApply.length + closedForms.length;

  if (loading) {
    return (
      <PageLayout width="workspace">
        <PageHeader title={t("myApplications")} />
        <SkeletonRegion>
          <SkeletonSection>
            <SkeletonRows rows={2} meta trailing />
          </SkeletonSection>
        </SkeletonRegion>
      </PageLayout>
    );
  }

  return (
    <PageLayout width="workspace">
      <PageHeader title={t("myApplications")} />
      <AlertModal
        open={draftToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setDraftToDelete(null);
        }}
        title={t("deleteApplicationDraftQuestion", {
          name: draftToDelete?.application_name ?? "",
        })}
        description={t("deleteApplicationDraftDescription")}
        cancelLabel={t("cancel")}
        confirmLabel={t("deleteApplicationDraft")}
        destructive
        pending={deleting}
        onConfirm={() => void deleteDraft()}
      >
        {Boolean(deleteError) && (
          <ContextualError
            message={apiErrorText(deleteError, t, t("couldNotDeleteApplicationDraft"))}
            error={deleteError}
            onRetry={deleting ? undefined : () => deleteDraft()}
          />
        )}
      </AlertModal>

      <PageSection prominent title={t("myResponses")}>
        {mine.error ? (
          <LoadFailure
            title={t("couldNotLoadYourApplications")}
            error={mine.error}
            onRetry={() => mine.refetch()}
          />
        ) : responses.length === 0 ? (
          <EmptyState inline art="folder" title={t("notAppliedYetTitle")} />
        ) : (
          <RowList>
            {responses.map((r) => (
              <PageRow
                key={r.id}
                href={`/my-applications/${r.application_id}`}
                title={r.application_name}
                subtitle={
                  r.submitted_at &&
                  t("submittedOnPrefix", {
                    date: formatEventDate(r.submitted_at, language, "dateTime"),
                  })
                }
                status={
                  r.closed ? (
                    <StatusBadge>{t("applicationClosed")}</StatusBadge>
                  ) : (
                    <StatusBadge tone={applicationStatusTone(r.status)}>
                      {statusLabel(r.status, t)}
                    </StatusBadge>
                  )
                }
                actions={
                  r.can_delete_draft ? (
                    <RowActions
                      menuLabel={t("rowActionsAria", { name: r.application_name })}
                      actions={[
                        {
                          id: "delete",
                          label: t("deleteApplicationDraft"),
                          icon: <TrashIcon aria-hidden="true" />,
                          destructive: true,
                          onSelect: () => {
                            setDeleteError(null);
                            setDraftToDelete(r);
                          },
                        },
                      ]}
                    />
                  ) : (
                    actionSpace
                  )
                }
              />
            ))}
          </RowList>
        )}
      </PageSection>

      <PageSection prominent title={t("allApplications")}>
        {open.error ? (
          <LoadFailure
            title={t("couldNotLoadOpenForms")}
            error={open.error}
            onRetry={() => open.refetch()}
          />
        ) : formCount === 0 ? (
          <EmptyState inline art="document" title={t("noOpenFormsTitle")} />
        ) : (
          <RowList>
            {openToApply.map((f) => (
              <PageRow
                key={f.id}
                href={`/my-applications/${f.id}`}
                title={f.name}
                subtitle={metaLine([
                  f.granted_role_name,
                  f.close_at && !f.late_grant
                    ? t("closesInline", {
                        date: formatEventDate(f.close_at, language, "dateTime"),
                      })
                    : null,
                ])}
                status={
                  f.waitlist_enabled && (
                    <StatusBadge tone="warning">{t("waitlistFull")}</StatusBadge>
                  )
                }
                actions={actionSpace}
              />
            ))}
            {closedForms.map((f) => (
              <PageRow
                key={f.id}
                href={null}
                title={f.name}
                subtitle={f.granted_role_name}
                status={<StatusBadge>{t("applicationClosed")}</StatusBadge>}
                actions={actionSpace}
              />
            ))}
          </RowList>
        )}
      </PageSection>
    </PageLayout>
  );
}
