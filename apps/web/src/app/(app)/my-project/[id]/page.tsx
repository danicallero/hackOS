"use client";

import { useParams } from "next/navigation";
import { PageState } from "@/components/common/page-state";
import { SkeletonRecord } from "@/components/common/skeletons";
import { ProjectEditor } from "@/components/projects/project-editor";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText, canRetry } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import type { NativeProject } from "@/lib/native-projects";

export default function MyProjectPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useLocale();
  const resource = useServerResource(["project", id, "member"], (signal) =>
    api.get<NativeProject>(`/api/me/projects/${id}`, { signal }),
  );
  const project = resource.data;
  if (resource.error)
    return (
      <PageState
        title={t("couldNotLoadProject")}
        description={apiErrorText(resource.error, t, t("couldNotLoadProject"))}
        onRetry={canRetry(resource.error) ? resource.reload : undefined}
      />
    );
  if (!project) return <SkeletonRecord />;
  return <ProjectEditor key={project.id} project={project} />;
}
