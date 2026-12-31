"use client";

// H11-H15

import {
  applicationStatusNeedsAction,
  applicationStatusTone,
} from "@hackos/shared/application-workflow";
import { useState } from "react";
import { ReviewModal } from "@/components/applications/review-modal";
import { EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { PageSection } from "@/components/common/page-section";
import { SkeletonRegion, SkeletonRows, SkeletonSection } from "@/components/common/skeletons";
import { RowStatus, StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { useServerResource } from "@/hooks/use-server-resource";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { applicationStatusLabel } from "@/lib/application-workflow";
import {
  type ApplicationForm,
  type FormSection,
  grantedRoleNameLabel,
  type ResponseRow,
  type ReviewEntry,
  type TemplateField,
} from "@/lib/applications";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { useOverlayPresence } from "@/lib/use-overlay-presence";

interface UserApplicationRow {
  id: number;
  application_id: number;
  application_name: string;
  application_granted_role_name: string | null;
  status: string;
  decision_sent: boolean;
  submitted_at: string | null;
}

interface ResponseDetailPayload {
  response: ResponseRow;
  user: {
    name: string | null;
    email: string;
    language: string | null;
    shirt_size: string | null;
    food_intolerances: number[];
    food_intolerance_notes: string | null;
  };
  application: Pick<ApplicationForm, "id" | "name"> & {
    template: TemplateField[];
    sections: FormSection[];
    ask_shirt_size: boolean;
    ask_food_intolerances: boolean;
    review_hidden_fields?: string[];
  };
  reviews: ReviewEntry[];
  avg_score: number | string | null;
  review_count: number;
}

export function ApplicationTab({ userId }: { userId: number }) {
  const { language, t } = useLocale();
  const applications = useServerResource(["user", userId, "applications"], (signal) =>
    api.get<{ responses: UserApplicationRow[] }>(`/api/users/${userId}/applications`, { signal }),
  );
  const rows = applications.data?.responses ?? null;
  const state = applications.loading
    ? "loading"
    : applications.error instanceof ApiError && applications.error.status === 403
      ? "forbidden"
      : applications.error
        ? "error"
        : "ready";
  const [selected, setSelected] = useState<{
    response: ResponseRow;
    applicationId: number;
    template: TemplateField[];
    sections: FormSection[];
    askShirtSize: boolean;
    askFoodIntolerances: boolean;
    reviewHiddenFields: string[];
  } | null>(null);
  const { open: reviewOpen, value: reviewed, key: reviewKey } = useOverlayPresence(selected);
  const [openingId, setOpeningId] = useState<number | null>(null);

  async function openResponse(responseId: number) {
    setOpeningId(responseId);
    try {
      const detail = await api.get<ResponseDetailPayload>(`/api/responses/${responseId}`);
      setSelected({
        response: {
          ...detail.response,
          name: detail.user.name,
          email: detail.user.email,
          user_language: detail.user.language,
          shirt_size: detail.user.shirt_size,
          food_intolerances: detail.user.food_intolerances,
          food_intolerance_notes: detail.user.food_intolerance_notes,
          avg_score: detail.avg_score,
          review_count: detail.review_count,
          reviews: detail.reviews,
        },
        applicationId: detail.application.id,
        template: detail.application.template,
        sections: detail.application.sections,
        askShirtSize: detail.application.ask_shirt_size,
        askFoodIntolerances: detail.application.ask_food_intolerances,
        reviewHiddenFields: detail.application.review_hidden_fields ?? [],
      });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotOpenApplication")), t("toastOpenApplication"));
    } finally {
      setOpeningId(null);
    }
  }

  if (state === "loading") {
    return (
      <SkeletonRegion>
        <SkeletonSection prominent>
          <SkeletonRows rows={3} meta trailing />
        </SkeletonSection>
      </SkeletonRegion>
    );
  }
  if (state === "forbidden") {
    return (
      <EmptyState
        art="locked"
        title={t("applicationsHiddenTitle")}
        description={t("needApplicationsReviewCap")}
      />
    );
  }
  if (state === "error" || !rows) {
    return (
      <LoadFailure
        title={t("couldNotLoadApplicationsTitle")}
        error={applications.error}
        onRetry={applications.reload}
      />
    );
  }
  if (rows.length === 0) {
    return <EmptyState art="list" title={t("noApplicationsYet")} />;
  }
  return (
    <PageSection prominent title={t("applications")}>
      <ul className="divide-border divide-y">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate type-label">{r.application_name}</p>
              <p className="type-meta">
                {grantedRoleNameLabel(r.application_granted_role_name, t)}
                {r.submitted_at
                  ? t("submittedOnInline", {
                      date: formatEventDate(r.submitted_at, language, "date"),
                    })
                  : t("draftInline")}
              </p>
            </div>
            <RowStatus>
              {applicationStatusNeedsAction(r.status, "staff") ? (
                <StatusBadge tone={applicationStatusTone(r.status)}>
                  {applicationStatusLabel(r.status, t)}
                </StatusBadge>
              ) : (
                <span className="text-sm">{applicationStatusLabel(r.status, t)}</span>
              )}
            </RowStatus>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={openingId === r.id}
              onClick={() => openResponse(r.id)}
              loading={openingId === r.id}
            >
              {t("open")}
              <span className="sr-only"> {r.application_name}</span>
            </Button>
          </li>
        ))}
      </ul>
      {reviewed && (
        <ReviewModal
          key={reviewKey}
          open={reviewOpen}
          response={reviewed.response}
          applicationId={reviewed.applicationId}
          template={reviewed.template}
          sections={reviewed.sections}
          askShirtSize={reviewed.askShirtSize}
          askFoodIntolerances={reviewed.askFoodIntolerances}
          reviewHiddenFields={reviewed.reviewHiddenFields}
          onClose={() => {
            setSelected(null);
            // Decisions leave the refresh for when the dialog closes (H14).
            void applications.reload();
          }}
          onChanged={applications.reload}
        />
      )}
    </PageSection>
  );
}
