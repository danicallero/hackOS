"use client";

// A demo project on its own page, where "Open project" leads (H18, H39).

import { useParams } from "next/navigation";
import { useMemo } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { SkeletonRecord } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { ProjectRecord, ProjectRecordHeader } from "@/components/projects/project-overview";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText, canRetry } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { nativeProjects } from "@/lib/native-projects";
import { projectCoverUrl } from "@/lib/project-assets";
import { buildDemoProject } from "../../content";
import { useCanUseJudgingDemo } from "../../use-demo-access";

export default function DemoProjectPage() {
  const id = Number(useParams<{ id: string }>().id);
  const { t } = useLocale();
  const canUse = useCanUseJudgingDemo();
  const form = useServerResource(["project-form"], () => nativeProjects.definition(), {
    enabled: canUse,
  });
  const project = useMemo(
    () => (form.data ? buildDemoProject(id, form.data, t, window.location.origin) : null),
    [form.data, id, t],
  );

  if (!canUse) return <AccessDenied ask={t("judgingAccessDeniedDesc")} />;
  if (form.error)
    return (
      <ContextualError
        message={apiErrorText(form.error, t, t("couldNotLoadProject"))}
        onRetry={canRetry(form.error) ? form.reload : undefined}
      />
    );
  if (!form.data) return <SkeletonRecord />;
  if (!project) return <EmptyState art="warning" title={t("couldNotLoadProject")} />;
  return (
    <ProjectRecord
      project={project}
      header={
        <ProjectRecordHeader
          name={project.name}
          image={projectCoverUrl(project.files)}
          back={{ href: "/judging/demo", label: t("judgingDemoTitle") }}
          state={<StatusBadge tone="warning">{t("judgingDemoTitle")}</StatusBadge>}
        />
      }
    />
  );
}
