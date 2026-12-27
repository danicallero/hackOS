"use client";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ClipboardTextIcon } from "@phosphor-icons/react/dist/csr/ClipboardText";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo } from "react";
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
import { LinkButton } from "@/components/ui/link-button";
import { useLoadErrorToast } from "@/hooks/use-load-error-toast";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { loadAllPages } from "@/lib/load-all-pages";
import type { NativeProject } from "@/lib/native-projects";
import { queueReviewsApi } from "@/lib/queue-reviews";
import { useSessionContext } from "@/lib/session";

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
  const canEditProjects = can(CAPABILITIES.PROJECTS_EDIT);
  // The editor takes a new object as a new read of the project.
  const project = useMemo(
    () =>
      resource.data && {
        ...resource.data,
        canEdit: resource.data.canEdit && canEditProjects,
      },
    [resource.data, canEditProjects],
  );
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
  useLoadErrorToast(reviews.error, reviews.reload, {
    failed: "couldNotLoadReviews",
    loaded: "reviewsLoaded",
  });
  if (!allowed) return <AccessDenied ask={t("projectAccessDeniedDesc")} />;
  if (resource.error)
    return (
      <PageState
        title={t("couldNotLoadProject")}
        description={apiErrorText(resource.error, t, t("couldNotLoadProject"))}
        error={resource.error}
        onRetry={resource.reload}
      />
    );
  if (!project) return <SkeletonRecord />;
  const matchingReviews = (reviews.data ?? []).filter((row) => row.repoId === project.id);
  const reviewsPending = canReviews && !reviews.data && !reviews.error;
  const reviewAction = reviewsPending ? (
    <Button variant="outline" loading>
      {t("review")}
    </Button>
  ) : matchingReviews.length === 1 ? (
    <LinkButton variant="outline" href={`/queue/reviews/${matchingReviews[0].entryId}`}>
      <ClipboardTextIcon aria-hidden="true" />
      {t("review")}
    </LinkButton>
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
  return <ProjectEditor key={project.id} project={project} reviewAction={reviewAction} staff />;
}
