"use client";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ClipboardTextIcon } from "@phosphor-icons/react/dist/csr/ClipboardText";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { PageState } from "@/components/common/page-state";
import { SkeletonRecord } from "@/components/common/skeletons";
import { ProjectEditor } from "@/components/projects/project-editor";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText, canRetry } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { loadAllPages } from "@/lib/load-all-pages";
import type { NativeProject } from "@/lib/native-projects";
import { queueReviewsApi } from "@/lib/queue-reviews";
import { useSessionContext } from "@/lib/session";
import { showErrorToast } from "@/lib/toast";
export default function StaffProjectPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useLocale();
  const { can, canAny, me } = useSessionContext();
  const allowed =
    canAny(CAPABILITIES.PROJECTS_READ, CAPABILITIES.PROJECTS_EDIT) ||
    Boolean(me?.isEnterpriseJudge || me?.isSponsorRep);
  const resource = useServerResource(
    ["project", id, "staff"],
    (signal) => api.get<NativeProject>(`/api/repos/${id}`, { signal }),
    { enabled: allowed },
  );
  const project = resource.data;
  const canReviews = can(CAPABILITIES.QUEUE_ADMIN) || Boolean(me?.isSponsorRep);
  const reviews = useServerResource(
    ["project-reviews", id, project?.name],
    (signal) =>
      loadAllPages(async (page) => {
        const result = await queueReviewsApi.list({ q: project?.name ?? "" }, page, signal);
        return { items: result.reviews, total: result.total };
      }),
    { enabled: canReviews && Boolean(project) },
  );
  const reviewsError = reviews.error;
  const reloadReviews = reviews.reload;
  // A toast, not an inline block: the error arrives after first paint and must not push the editor
  // down (H72).
  useEffect(() => {
    if (!reviewsError) return;
    showErrorToast(reviewsError, t("couldNotLoadReviews"), {
      action: { label: t("retry"), onClick: reloadReviews },
    });
  }, [reviewsError, reloadReviews, t]);
  if (!allowed) return <AccessDenied ask={t("projectAccessDeniedDesc")} />;
  if (resource.error)
    return (
      <PageState
        title={t("couldNotLoadProject")}
        description={apiErrorText(resource.error, t, t("couldNotLoadProject"))}
        onRetry={canRetry(resource.error) ? resource.reload : undefined}
      />
    );
  if (!project) return <SkeletonRecord />;
  const matchingReviews = (reviews.data ?? []).filter((row) => row.repoId === project.id);
  const reviewsPending = canReviews && !reviews.data && !reviews.error;
  const reviewAction = reviewsPending ? (
    <Button variant="outline" disabled>
      <ClipboardTextIcon aria-hidden="true" />
      {t("review")}
    </Button>
  ) : matchingReviews.length === 1 ? (
    <Button asChild variant="outline">
      <Link href={`/queue/reviews/${matchingReviews[0].entryId}`}>
        <ClipboardTextIcon aria-hidden="true" />
        {t("review")}
      </Link>
    </Button>
  ) : matchingReviews.length > 1 ? (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          <ClipboardTextIcon aria-hidden="true" />
          {t("review")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {matchingReviews.map((row) => (
          <DropdownMenuItem key={row.entryId} asChild>
            <Link href={`/queue/reviews/${row.entryId}`}>{row.challengeTitle}</Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  ) : undefined;
  return (
    <ProjectEditor
      key={project.id}
      project={{ ...project, canEdit: project.canEdit && can(CAPABILITIES.PROJECTS_EDIT) }}
      reviewAction={reviewAction}
      staff
    />
  );
}
