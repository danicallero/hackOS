"use client";

// H12, H14: every user; no capability gate.

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import Link from "next/link";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageSection, RowList } from "@/components/common/page-section";
import { SkeletonRegion, SkeletonRows, SkeletonSection } from "@/components/common/skeletons";
import { RowStatus, StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { applicationStatusTone } from "@/lib/application-workflow";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { type MyResponseSummary, type PublicForm, statusLabel } from "@/lib/my-applications";
import { fetchPublicApplications, PUBLIC_APPLICATIONS_KEY } from "@/lib/public-content";
import { cn } from "@/lib/utils";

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
              <div key={r.id} className="list-row flex min-w-0 items-center gap-3">
                <Link
                  href={`/my-applications/${r.application_id}`}
                  className="row-target flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2"
                >
                  <RowText
                    title={r.application_name}
                    meta={
                      r.submitted_at
                        ? t("submittedOnPrefix", {
                            date: formatEventDate(r.submitted_at, language, "dateTime"),
                          })
                        : t("notSubmittedYet")
                    }
                    muted={r.closed}
                  />
                  {r.closed ? (
                    <RowStatus>
                      <StatusBadge>{t("applicationClosed")}</StatusBadge>
                    </RowStatus>
                  ) : (
                    !r.can_delete_draft && (
                      <RowStatus>
                        <StatusBadge tone={applicationStatusTone(r.status)}>
                          {statusLabel(r.status, t)}
                        </StatusBadge>
                      </RowStatus>
                    )
                  )}
                </Link>
                {r.can_delete_draft && (
                  <Button
                    variant="outline"
                    size="xs"
                    className="shrink-0"
                    onClick={() => {
                      setDeleteError(null);
                      setDraftToDelete(r);
                    }}
                  >
                    {t("deleteApplicationDraft")}
                    <span className="sr-only">: {r.application_name}</span>
                  </Button>
                )}
              </div>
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
              <div key={f.id} className="list-row flex min-h-14 min-w-0 items-center gap-3 py-2">
                <RowText
                  title={f.name}
                  meta={[
                    f.waitlist_enabled ? t("waitlistFull") : null,
                    f.granted_role_name,
                    f.close_at && !f.late_grant
                      ? t("closesInline", {
                          date: formatEventDate(f.close_at, language, "dateTime"),
                        })
                      : null,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                />
                <LinkButton
                  variant="outline"
                  className="shrink-0"
                  href={`/my-applications/${f.id}`}
                >
                  {f.waitlist_enabled ? t("joinWaitlist") : t("applyNow")}
                  <span className="sr-only">: {f.name}</span>
                </LinkButton>
              </div>
            ))}
            {closedForms.map((f) => (
              <div key={f.id} className="list-row flex min-h-14 min-w-0 items-center gap-3 py-2">
                <RowText title={f.name} meta={f.granted_role_name} muted />
                <RowStatus>
                  <StatusBadge>{t("applicationClosed")}</StatusBadge>
                </RowStatus>
              </div>
            ))}
          </RowList>
        )}
      </PageSection>
    </PageLayout>
  );
}

function RowText({
  title,
  meta,
  muted = false,
}: {
  title: string;
  meta?: string | null;
  muted?: boolean;
}) {
  return (
    <span className="min-w-0 flex-1">
      <span className={cn("block type-row-title text-pretty", muted && "text-muted-foreground")}>
        {title}
      </span>
      {meta && <span className="block type-meta">{meta}</span>}
    </span>
  );
}
