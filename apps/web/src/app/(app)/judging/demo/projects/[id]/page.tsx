"use client";

// A demo project on its own page, where "Open project" leads (H18, H39).

import { useParams } from "next/navigation";
import { useMemo } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { Spinner } from "@/components/common/spinner";
import { StatusBadge } from "@/components/common/status-badge";
import { UserAvatar } from "@/components/common/user-avatar";
import { ProjectAnswers } from "@/components/projects/project-answers";
import { ProjectAsideBlock } from "@/components/projects/project-aside-block";
import { ProjectDescriptionLinks } from "@/components/projects/project-description-links";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { textForDisplay } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import { nativeProjects } from "@/lib/native-projects";
import { buildDemoProject } from "../../content";
import { canRetry, useCanUseJudgingDemo } from "../../use-demo-access";

export default function DemoProjectPage() {
  const id = Number(useParams<{ id: string }>().id);
  const { t, language } = useLocale();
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
  if (!form.data) return <Spinner />;
  if (!project) return <EmptyState title={t("couldNotLoadProject")} />;
  return (
    <PageLayout>
      <PageHeader
        context={<BackLink href="/judging/demo" label={t("judgingDemoTitle")} />}
        title={project.name}
        state={<StatusBadge tone="warning">{t("judgingDemoTitle")}</StatusBadge>}
      />
      <div className="grid w-full items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <ProjectAnswers
          project={project}
          language={language ?? "en"}
          descriptionLabel={t("projectDescriptionFieldLabel")}
        />
        <aside className="min-w-0 space-y-8 lg:sticky lg:top-6">
          <ProjectAsideBlock title={t("surfaceTeam")}>
            <ul className="divide-y divide-border/60">
              {project.members.map((member) => {
                const name = `${member.name ?? ""} ${member.surname ?? ""}`.trim();
                return (
                  <li key={member.userId} className="flex items-center gap-3 py-3">
                    <UserAvatar
                      userId={member.userId}
                      name={name}
                      image={null}
                      className="size-10"
                      decorative
                    />
                    <span className="min-w-0 flex-1 wrap-anywhere">{name}</span>
                  </li>
                );
              })}
            </ul>
          </ProjectAsideBlock>
          <ProjectAsideBlock title={t("challenges")}>
            <ul className="divide-y divide-border/60">
              {project.challenges.map((challenge) => (
                <li key={challenge.id} className="py-3 font-medium wrap-anywhere">
                  {textForDisplay(challenge.title, language)}
                </li>
              ))}
            </ul>
          </ProjectAsideBlock>
          <ProjectDescriptionLinks
            links={{ githubUrl: project.githubUrl, demoUrl: project.demoUrl }}
          />
        </aside>
      </div>
    </PageLayout>
  );
}
