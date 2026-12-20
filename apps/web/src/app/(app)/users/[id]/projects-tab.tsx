"use client";

// The person's projects and their queue state across challenges (H16-H17).

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import Link from "next/link";
import { useMemo } from "react";
import { type Column, DataTable } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { ListToolbar } from "@/components/common/list-toolbar";
import { Spinner } from "@/components/common/spinner";
import { Button } from "@/components/ui/button";
import { useListSearch } from "@/hooks/use-list-search";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { type Translate, useLocale } from "@/lib/i18n";
import { type RepoWithExtras, userProjects } from "@/lib/projects";
import { matchesSearch } from "@/lib/search-text";

function buildProjectColumns(t: Translate): Column<RepoWithExtras>[] {
  return [
    {
      id: "name",
      header: t("colProject"),
      sortValue: (project) => project.name.toLowerCase(),
      cell: (project) => <span className="font-medium">{project.name}</span>,
    },
    {
      id: "challenges",
      header: t("challenges"),
      sortValue: (project) => project.challenges?.length ?? 0,
      cell: (project) =>
        project.challenges?.length ? (
          <span className="text-muted-foreground wrap-anywhere text-sm">
            {project.challenges
              .map((challenge) =>
                typeof challenge.title === "string" ? challenge.title : challenge.title.en,
              )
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
            {demoUrl && <ProjectLink href={demoUrl} label={t("projectLinkDemo")} />}
            {githubUrl && <ProjectLink href={githubUrl} label={t("projectLinkRepository")} />}
            {!demoUrl && !githubUrl && (
              <span className="text-muted-foreground text-sm">{t("none")}</span>
            )}
          </div>
        );
      },
    },
  ];
}

function ProjectLink({ href, label }: { href: string; label: string }) {
  return (
    <Button variant="ghost" size="sm" asChild className="px-2">
      <a href={href} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()}>
        <ArrowSquareOutIcon aria-hidden="true" className="size-4" />
        {label}
      </a>
    </Button>
  );
}

export function ProjectsTab({ userId }: { userId: number }) {
  const { t } = useLocale();
  const search = useListSearch();
  const resource = useServerResource(["user", userId, "projects"], (signal) =>
    userProjects(userId, signal),
  );
  const projects = resource.data?.projects ?? [];
  const error = resource.error
    ? apiErrorText(resource.error, t, t("couldNotLoadUserProjects"))
    : "";
  const projectColumns = useMemo(() => buildProjectColumns(t), [t]);

  if (resource.loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Spinner className="size-6" />
      </div>
    );
  }

  if (error) {
    return (
      <EmptyState
        title={t("projectsCouldNotLoad")}
        description={error}
        action={
          <Button variant="outline" onClick={resource.reload}>
            {t("tryAgain")}
          </Button>
        }
      />
    );
  }

  if (projects.length === 0) {
    return (
      <EmptyState
        title={t("noProjectsYet")}
        action={
          <Button variant="outline" asChild>
            <Link href="/projects">{t("openProjects")}</Link>
          </Button>
        }
      />
    );
  }

  const visible = projects.filter((project) =>
    matchesSearch(
      `${project.name} ${(project.challenges ?? []).map((challenge) => (typeof challenge.title === "string" ? challenge.title : challenge.title.en)).join(" ")}`,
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
        columns={projectColumns}
        data={visible}
        getRowId={(project) => String(project.id)}
        getRowHref={(project) => `/projects/${project.id}`}
        getRowLabel={(project) => project.name}
        filteredEmpty={{ active: Boolean(search.query), onClear: () => search.setValue("") }}
        pageSize={10}
      />
    </div>
  );
}
