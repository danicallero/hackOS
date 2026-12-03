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
import { SectionCard } from "@/components/common/section-card";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { fetchPublicApplications, PUBLIC_APPLICATIONS_KEY } from "@/lib/public-content";
import { cn } from "@/lib/utils";
import { type MyResponseSummary, type PublicForm, statusLabel, statusTone } from "./lib";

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
      <PageLayout aria-busy="true">
        <PageHeader title={t("myApplications")} />
        <div role="status" className="space-y-4">
          <span className="sr-only">{t("loading")}</span>
          <Skeleton className="h-28 rounded-lg" />
          <Skeleton className="h-28 rounded-lg" />
        </div>
      </PageLayout>
    );
  }

  return (
    <PageLayout>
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

      <SectionCard
        title={t("myResponses")}
        state={<span className="type-meta tabular-nums">{responses.length}</span>}
        bodyClassName={responses.length === 0 && !responsesError ? "p-0" : "space-y-2"}
      >
        {responsesError ? (
          <ContextualError message={responsesError} onRetry={() => mine.refetch()} />
        ) : responses.length === 0 ? (
          <EmptyState title={t("notAppliedYetTitle")} description={t("notAppliedYetDesc")} />
        ) : (
          responses.map((r) => (
            <div
              key={r.id}
              className={cn(
                "flex min-w-0 flex-wrap items-center gap-3 rounded-lg border px-4 py-3",
                r.closed && "bg-muted/50 border-dashed",
              )}
            >
              <Link
                href={`/my-applications/${r.application_id}`}
                className="hover:bg-muted/50 flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3 rounded-control focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-pretty font-medium">{r.application_name}</div>
                  <div className="text-muted-foreground text-xs">
                    {r.submitted_at
                      ? t("submittedOnPrefix", {
                          date: formatEventDate(r.submitted_at, language, "dateTime"),
                        })
                      : t("notSubmittedYet")}
                  </div>
                </div>
                {r.closed ? (
                  <StatusBadge className="shrink-0" tone="neutral">
                    {t("applicationClosed")}
                  </StatusBadge>
                ) : (
                  !r.can_delete_draft && (
                    <StatusBadge className="shrink-0" tone={statusTone(r.status)}>
                      {statusLabel(r.status, t)}
                    </StatusBadge>
                  )
                )}
              </Link>
              {r.can_delete_draft && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setDeleteError(null);
                    setDraftToDelete(r);
                  }}
                >
                  {t("deleteApplicationDraft")}
                </Button>
              )}
            </div>
          ))
        )}
      </SectionCard>

      <SectionCard
        title={t("allApplications")}
        state={<span className="type-meta tabular-nums">{formCount}</span>}
        bodyClassName={formCount === 0 && !formsError ? "p-0" : "space-y-2"}
      >
        {formsError ? (
          <ContextualError message={formsError} onRetry={() => open.refetch()} />
        ) : formCount === 0 ? (
          <EmptyState title={t("noOpenFormsTitle")} description={t("noOpenFormsDesc")} />
        ) : (
          openToApply.map((f) => (
            <div
              key={f.id}
              className="flex min-w-0 flex-wrap items-start justify-between gap-3 rounded-lg border px-4 py-3"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="text-pretty font-medium">{f.name}</div>
                <div className="text-muted-foreground text-xs">
                  {f.waitlist_enabled && (
                    <span className="text-foreground font-medium">
                      {t("waitlistFull")}
                      {f.granted_role_name ? " · " : ""}
                    </span>
                  )}
                  {f.granted_role_name && <span>{f.granted_role_name}</span>}
                  {f.close_at
                    ? t("closesInline", { date: formatEventDate(f.close_at, language, "dateTime") })
                    : ""}
                </div>
              </div>
              <Button asChild size="sm" className="w-full sm:w-auto">
                <Link href={`/my-applications/${f.id}`}>
                  {f.waitlist_enabled ? t("joinWaitlist") : t("apply")}
                </Link>
              </Button>
            </div>
          ))
        )}
        {!formsError &&
          closedForms.map((f) => (
            <div
              key={f.id}
              className="bg-muted/50 flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed px-4 py-3"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="text-muted-foreground text-pretty font-medium">{f.name}</div>
                <div className="text-muted-foreground text-xs">
                  {[f.granted_role_name, formatEventDate(f.close_at, language, "dateTime")]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </div>
              <StatusBadge className="shrink-0" tone="neutral">
                {t("applicationClosed")}
              </StatusBadge>
            </div>
          ))}
      </SectionCard>
    </PageLayout>
  );
}
