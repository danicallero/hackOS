"use client";

// H16-H17

import { useMemo } from "react";
import { type Column, DataTable } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { ListToolbar } from "@/components/common/list-toolbar";
import { LoadFailure } from "@/components/common/load-failure";
import { LinkButton } from "@/components/ui/link-button";
import { useListSearch } from "@/hooks/use-list-search";
import { useServerResource } from "@/hooks/use-server-resource";
import { textForDisplay } from "@/lib/challenges";
import { type Translate, useLocale } from "@/lib/i18n";
import { type RepoWithExtras, userProjects } from "@/lib/projects";
import { matchesSearch } from "@/lib/search-text";
import type { Language } from "@/lib/types";

function buildProjectColumns(t: Translate, language: Language): Column<RepoWithExtras>[] {
  return [
    {
      id: "name",
      header: t("colProject"),
      sortValue: (project) => project.name.toLowerCase(),
      cell: (project) => <span className="type-row-title">{project.name}</span>,
    },
    {
      id: "challenges",
      header: t("challenges"),
      sortValue: (project) => project.challenges?.length ?? 0,
      cell: (project) =>
        project.challenges?.length ? (
          <span className="text-muted-foreground wrap-anywhere text-sm">
            {project.challenges
              .map((challenge) => textForDisplay(challenge.title, language))
              .join(", ")}
          </span>
        ) : (
          <span className="text-muted-foreground text-sm">{t("none")}</span>
        ),
    },
    {
      id: "links",
      header: t("colLinks"),
      cell: (project) => {
        const demoUrl = typeof project.demoUrl === "string" ? project.demoUrl : null;
        const githubUrl = typeof project.githubUrl === "string" ? project.githubUrl : null;

        return (
          <div className="flex flex-wrap gap-2">
            {demoUrl && (
              <ProjectLink href={demoUrl} label={t("projectLinkDemo")} project={project.name} />
            )}
            {githubUrl && (
              <ProjectLink
                href={githubUrl}
                label={t("projectLinkRepository")}
                project={project.name}
              />
            )}
            {!demoUrl && !githubUrl && (
              <span className="text-muted-foreground text-sm">{t("none")}</span>
            )}
          </div>
        );
      },
    },
  ];
}

function ProjectLink({ href, label, project }: { href: string; label: string; project: string }) {
  return (
    <LinkButton
      variant="ghost"
      size="xs"
      href={href}
      newTab
      onClick={(event) => event.stopPropagation()}
    >
      {label}
      <span className="sr-only">: {project}</span>
    </LinkButton>
  );
}

export function ProjectsTab({ userId }: { userId: number }) {
  const { t, language } = useLocale();
  const search = useListSearch();
  const resource = useServerResource(["user", userId, "projects"], (signal) =>
    userProjects(userId, signal),
  );
  const projects = resource.data?.projects ?? [];
  const projectColumns = useMemo(() => buildProjectColumns(t, language), [t, language]);

  if (resource.error) {
    return (
      <LoadFailure
        title={t("projectsCouldNotLoad")}
        error={resource.error}
        onRetry={resource.reload}
      />
    );
  }

  if (!resource.loading && projects.length === 0) {
    return (
      <EmptyState
        art="folder"
        title={t("noProjectsYet")}
        action={
          <LinkButton variant="outline" href="/projects">
            {t("projects")}
          </LinkButton>
        }
      />
    );
  }

  const visible = projects.filter((project) =>
    matchesSearch(
      `${project.name} ${(project.challenges ?? []).map((challenge) => textForDisplay(challenge.title, language)).join(" ")}`,
      search.query,
    ),
  );

  return (
    <div className="space-y-4">
      <ListToolbar
        search={{
          label: t("searchProjectsPlaceholder"),
          value: search.value,
          onValueChange: search.setValue,
        }}
      />
      <DataTable
        label={t("projects")}
        columns={projectColumns}
        data={visible}
        getRowId={(project) => String(project.id)}
        getRowHref={(project) => `/projects/${project.id}`}
        loading={resource.loading}
        empty={{ title: t("noProjectsYet"), art: "folder" }}
        filteredEmpty={{ active: Boolean(search.query), onClear: () => search.setValue("") }}
        pageSize={10}
      />
    </div>
  );
}
