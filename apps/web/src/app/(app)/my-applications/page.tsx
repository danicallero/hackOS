"use client";

// Participant "My applications" landing (H12, H14): the authenticated user sees
// every response they've started/submitted (with its masked status) plus every
// open or closed form they haven't applied to. No capability gate — every user.
//
// Data:
//   GET /api/me/applications      → { responses } (my responses, masked status)
//   GET /api/public/applications  → { applications, closed } (open forms w/ template)

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import Link from "next/link";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageSection, RowList } from "@/components/common/page-section";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { applicationStatusTone } from "@/lib/application-workflow";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { fetchPublicApplications, PUBLIC_APPLICATIONS_KEY } from "@/lib/public-content";
import { cn } from "@/lib/utils";
import { type MyResponseSummary, type PublicForm, statusLabel } from "./lib";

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
  const responsesError = mine.error
    ? apiErrorText(mine.error, t, t("couldNotLoadYourApplications"))
    : null;
  const formsError = open.error
    ? apiErrorText(open.error, t, t("couldNotLoadYourApplications"))
    : null;
  const [deleting, setDeleting] = useState(false);
  const [draftToDelete, setDraftToDelete] = useState<MyResponseSummary | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function deleteDraft() {
    if (!draftToDelete || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.delete(`/api/applications/${draftToDelete.application_id}/response`);
      mine.refetch();
      setDraftToDelete(null);
    } catch (error) {
      setDeleteError(apiErrorText(error, t, t("couldNotDeleteApplicationDraft")));
    } finally {
      setDeleting(false);
    }
  }

  // Forms I haven't started a response for yet.
  const applied = new Set(responses.map((r) => r.application_id));
  const openToApply = forms.filter((f) => !applied.has(f.id));
  const closedForms = (open.data?.closed ?? []).filter((f) => !applied.has(f.id));
  const formCount = openToApply.length + closedForms.length;

  if (loading) {
    return (
      <PageLayout aria-busy="true" width="reading">
        <PageHeader title={t("myApplications")} />
        <div role="status" className="space-y-3">
          <span className="sr-only">{t("loading")}</span>
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      </PageLayout>
    );
  }

  return (
    <PageLayout width="reading">
      <PageHeader title={t("myApplications")} />
      <AlertModal
        open={draftToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setDraftToDelete(null);
        }}
        title={t("deleteApplicationDraft")}
        description={t("deleteApplicationDraftDescription", {
          name: draftToDelete?.application_name ?? "",
        })}
        cancelLabel={t("cancel")}
        confirmLabel={t("deleteApplicationDraft")}
        destructive
        pending={deleting}
        onConfirm={() => void deleteDraft()}
      >
        {deleteError && (
          <ContextualError
            message={deleteError}
            onRetry={deleting ? undefined : () => void deleteDraft()}
          />
        )}
      </AlertModal>

      <PageSection prominent title={t("myResponses")}>
        {responsesError ? (
          <ContextualError message={responsesError} onRetry={() => mine.refetch()} />
        ) : responses.length === 0 ? (
          <EmptyState inline className="py-3" title={t("notAppliedYetTitle")} />
        ) : (
          <RowList>
            {responses.map((r) => (
              <div key={r.id} className="flex min-w-0 items-center gap-3">
                <Link
                  href={`/my-applications/${r.application_id}`}
                  className="row-link flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2"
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
                    <StatusBadge className="shrink-0" tone="neutral">
                      {t("applicationClosed")}
                    </StatusBadge>
                  ) : (
                    !r.can_delete_draft && (
                      <StatusBadge className="shrink-0" tone={applicationStatusTone(r.status)}>
                        {statusLabel(r.status, t)}
                      </StatusBadge>
                    )
                  )}
                </Link>
                {r.can_delete_draft && (
                  <Button
                    variant="outline"
                    className="shrink-0"
                    onClick={() => {
                      setDeleteError(null);
                      setDraftToDelete(r);
                    }}
                  >
                    {t("deleteApplicationDraft")}
                  </Button>
                )}
              </div>
            ))}
          </RowList>
        )}
      </PageSection>

      <PageSection prominent title={t("allApplications")}>
        {formsError ? (
          <ContextualError message={formsError} onRetry={() => open.refetch()} />
        ) : formCount === 0 ? (
          <EmptyState inline art="list" className="py-3" title={t("noOpenFormsTitle")} />
        ) : (
          <RowList>
            {openToApply.map((f) => (
              <div key={f.id} className="flex min-h-14 min-w-0 items-center gap-3 py-2">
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
                <Button asChild className="shrink-0">
                  <Link href={`/my-applications/${f.id}`}>
                    {f.waitlist_enabled ? t("joinWaitlist") : t("apply")}
                  </Link>
                </Button>
              </div>
            ))}
            {closedForms.map((f) => (
              <div key={f.id} className="flex min-h-14 min-w-0 items-center gap-3 py-2">
                <RowText title={f.name} meta={f.granted_role_name} muted />
                <StatusBadge className="shrink-0" tone="neutral">
                  {t("applicationClosed")}
                </StatusBadge>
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
      <span className={cn("block font-medium text-pretty", muted && "text-muted-foreground")}>
        {title}
      </span>
      {meta && <span className="block text-[13px] leading-5 text-muted-foreground">{meta}</span>}
    </span>
  );
}
