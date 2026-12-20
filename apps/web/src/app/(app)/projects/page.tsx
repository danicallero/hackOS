"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import { ListChecksIcon } from "@phosphor-icons/react/dist/csr/ListChecks";
import { TrophyIcon } from "@phosphor-icons/react/dist/csr/Trophy";
import Link from "next/link";
import { useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { type Column, DataTable, type SortKey } from "@/components/common/data-table";
import { IconButton } from "@/components/common/icon-button";
import { ListToolbar } from "@/components/common/list-toolbar";
import { PageLayout } from "@/components/common/page-layout";
import { ProjectsSectionHeader } from "@/components/common/section-navigation";
import { StatusBadge } from "@/components/common/status-badge";
import { CreateProjectPanel } from "@/components/projects/create-project-panel";
import { ProjectListRow } from "@/components/projects/project-list-row";
import { Button } from "@/components/ui/button";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import {
  loadProjectActivity,
  loadStaffProjectPage,
  type NativeProject,
} from "@/lib/native-projects";
import { useSessionContext } from "@/lib/session";
import {
  STAFF_PROJECT_PAGE_SIZE,
  staffProjectKey,
  staffProjectQuery,
} from "@/lib/staff-project-list";

const SEARCH_DEBOUNCE_MS = 300;

export default function ProjectsPage() {
  const { t, language } = useLocale();
  const { can, canAny, me } = useSessionContext();
  const canEdit = can(CAPABILITIES.PROJECTS_EDIT);
  const allowed =
    canAny(CAPABILITIES.PROJECTS_READ, CAPABILITIES.PROJECTS_EDIT) ||
    Boolean(me?.isEnterpriseJudge || me?.isSponsorRep);
  const [createOpen, setCreateOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [submission, setSubmission] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [sort, setSort] = useState<SortKey[]>([]);
  const [offset, setOffset] = useState(0);
  const debouncedSearch = useDebouncedValue(search.trim(), SEARCH_DEBOUNCE_MS);
  const filterSignature = `${debouncedSearch}|${submission}|${challengeId}|${JSON.stringify(sort)}`;
  const [trackedSignature, setTrackedSignature] = useState(filterSignature);
  if (trackedSignature !== filterSignature) {
    setTrackedSignature(filterSignature);
    setOffset(0);
  }
  const query = staffProjectQuery({
    search: debouncedSearch,
    submission,
    challengeId,
    sort,
    offset,
  });
  const resource = useServerResource(
    staffProjectKey(query),
    (signal) => loadStaffProjectPage(query, signal),
    { enabled: allowed },
  );
  const challenges = useServerResource(
    ["project-challenges"],
    (signal) =>
      api.get<{ challengeId: number; title: string | Record<string, string> }[]>(
        "/api/projects/estimates",
        { signal },
      ),
    { enabled: allowed },
  );
  const projects = resource.data?.repos ?? [];
  const total = resource.data?.total ?? 0;
  const counts = resource.data?.counts;
  const activity = useServerResource(
    ["projects", "github-activity", projects.map((project) => project.id).join(",")],
    (signal) =>
      loadProjectActivity(
        projects.map((project) => project.id),
        signal,
      ),
    { enabled: can(CAPABILITIES.PROJECTS_READ) && resource.data !== null },
  );
  const activityOf = activity.data ?? new Map();
  const hasFilters = Boolean(debouncedSearch || submission || challengeId);
  const rangeStart = total === 0 ? 0 : query.offset + 1;
  const rangeEnd = Math.min(query.offset + STAFF_PROJECT_PAGE_SIZE, total);
  const columns: Column<NativeProject>[] = [
    {
      id: "name",
      header: t("projectNameLabel"),
      sortable: true,
      cell: (project) => (
        <Link href={`/projects/${project.id}`} className="wrap-anywhere font-medium">
          {project.name}
        </Link>
      ),
    },
    {
      id: "members",
      header: t("surfaceTeam"),
      cell: (project) =>
        project.members
          ?.filter((member) => member.status === "active")
          .map((member) => member.name)
          .join(", "),
    },
    {
      id: "status",
      header: t("inviteStatus"),
      cell: (project) => (
        <StatusBadge tone={project.submissionStatus === "submitted" ? "success" : "neutral"}>
          {t(project.submissionStatus === "submitted" ? "dataStatusSubmitted" : "dataStatusDraft")}
        </StatusBadge>
      ),
    },
    ...(can(CAPABILITIES.PROJECTS_READ)
      ? [
          {
            id: "commits",
            header: t("githubCommits"),
            align: "right" as const,
            sortable: true,
            cell: (project: NativeProject) => activityOf.get(project.id)?.commits ?? "–",
          },
          {
            id: "pullRequests",
            header: t("githubPullRequests"),
            align: "right" as const,
            sortable: true,
            cell: (project: NativeProject) => activityOf.get(project.id)?.pullRequests ?? "–",
          },
        ]
      : []),
  ];
  if (!allowed) return <AccessDenied ask={t("projectAccessDeniedDesc")} />;
  return (
    <PageLayout>
      <ProjectsSectionHeader
        management
        secondaryActions={
          <>
            {can(CAPABILITIES.EXPORTS_RUN) && (
              <Button asChild variant="outline">
                <a href={`${API_URL}/api/exports/projects.csv`}>{t("exportCsv")}</a>
              </Button>
            )}
            {(canEdit || can(CAPABILITIES.EVENT_MANAGE)) && (
              <IconButton asChild label={t("projectSettingsTitle")} variant="outline">
                <Link href="/projects/settings">
                  <GearSixIcon aria-hidden="true" />
                </Link>
              </IconButton>
            )}
          </>
        }
        primaryAction={
          canEdit && <Button onClick={() => setCreateOpen(true)}>{t("staffCreateProject")}</Button>
        }
      />
      <ListToolbar
        search={{
          value: search,
          onValueChange: setSearch,
          label: t("search"),
          placeholder: t("projectNameLabel"),
        }}
        filters={[
          {
            id: "submission",
            label: t("inviteStatus"),
            icon: ListChecksIcon,
            type: "single",
            value: submission || "all",
            resetValue: "all",
            onChange: (value) => setSubmission(value === "all" ? "" : value),
            options: [
              {
                value: "submitted",
                label: t("dataStatusSubmitted"),
                tone: "success",
                count: counts?.submitted,
              },
              {
                value: "draft",
                label: t("dataStatusDraft"),
                tone: "neutral",
                count: counts?.draft,
              },
              { value: "all", label: t("allStatuses") },
            ],
          },
          ...((challenges.data?.length ?? 0) > 0
            ? [
                {
                  id: "challenge",
                  label: t("challenge"),
                  icon: TrophyIcon,
                  type: "single" as const,
                  value: challengeId || "all",
                  resetValue: "all",
                  onChange: (value: string) => setChallengeId(value === "all" ? "" : value),
                  options: [
                    ...(challenges.data ?? []).map((challenge) => ({
                      value: String(challenge.challengeId),
                      label:
                        typeof challenge.title === "string"
                          ? challenge.title
                          : challenge.title[language] || challenge.title.en || "",
                    })),
                    { value: "all", label: t("allChallenges") },
                  ],
                },
              ]
            : []),
        ]}
      />
      <DataTable
        columns={columns}
        data={projects}
        sort={sort}
        onSortChange={(next) => setSort(next.slice(0, 1))}
        getRowId={(project) => String(project.id)}
        loading={resource.loading && resource.data === null}
        error={
          resource.error
            ? {
                message: apiErrorText(resource.error, t, t("couldNotLoadProjects")),
                onRetry: resource.reload,
              }
            : undefined
        }
        empty={{ title: t("noProjectsYet") }}
        filteredEmpty={{
          active: hasFilters,
          onClear: () => {
            setSearch("");
            setSubmission("");
            setChallengeId("");
          },
        }}
        renderMobileRow={(project) => (
          <>
            <ProjectListRow project={project} href={`/projects/${project.id}`} variant="plain" />
            {can(CAPABILITIES.PROJECTS_READ) && (
              <dl className="flex flex-wrap gap-x-3 gap-y-1 px-4 pb-3 text-sm">
                <div className="flex items-baseline gap-2">
                  <dt className="text-muted-foreground">{t("githubCommits")}</dt>
                  <dd className="tabular-nums">{activityOf.get(project.id)?.commits ?? "–"}</dd>
                </div>
                <div className="flex items-baseline gap-2">
                  <dt className="text-muted-foreground">{t("githubPullRequests")}</dt>
                  <dd className="tabular-nums">
                    {activityOf.get(project.id)?.pullRequests ?? "–"}
                  </dd>
                </div>
              </dl>
            )}
          </>
        )}
        getRowHref={(project) => `/projects/${project.id}`}
        getRowLabel={(project) => project.name}
      />
      {total > 0 && (
        <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-muted-foreground text-xs">
            {t("rangeOfTotal", { start: rangeStart, end: rangeEnd, total })}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={offset === 0}
              onClick={() => setOffset((current) => Math.max(0, current - STAFF_PROJECT_PAGE_SIZE))}
            >
              {t("previous")}
            </Button>
            <Button
              variant="outline"
              disabled={rangeEnd >= total}
              onClick={() => setOffset((current) => current + STAFF_PROJECT_PAGE_SIZE)}
            >
              {t("next")}
            </Button>
          </div>
        </div>
      )}
      <CreateProjectPanel open={createOpen} onOpenChange={setCreateOpen} />
    </PageLayout>
  );
}
