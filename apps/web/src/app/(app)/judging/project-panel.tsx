"use client";

// H32, H36-H39

import { projectDescriptionField } from "@hackos/shared/forms";
import { youtubeEmbedUrl } from "@hackos/shared/youtube";
import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { ContextualError } from "@/components/common/contextual-error";
import { Property, PropertyList } from "@/components/common/property-list";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { answeredFields, ProjectAnswer, ProjectText } from "@/components/projects/project-answers";
import { NewTabNote } from "@/components/ui/new-tab-note";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import type { TemplateField } from "@/lib/applications";
import { textForDisplay } from "@/lib/challenges";
import { externalUrlHref } from "@/lib/external-url";
import { useLocale } from "@/lib/i18n";
import type { NativeProject } from "@/lib/native-projects";
import type { QueueEntry } from "@/lib/queue";
import { cn } from "@/lib/utils";
import { JUDGING_ANCHORS, judgingAnchor } from "./judging-anchors";
import { useJudgingSource } from "./judging-source";

interface ProjectLink {
  label: string;
  href: string;
}

export function teamMembers(entry: QueueEntry) {
  return (entry.repo_members ?? [])
    .map((member) => ({
      member,
      label: `${member.name ?? ""} ${member.surname ?? ""}`.trim() || member.email,
    }))
    .filter(({ label }) => Boolean(label));
}

export function useEntryProject(entry: QueueEntry) {
  const { t, language } = useLocale();
  const { api, cacheScope, projectHref } = useJudgingSource();
  const resource = useServerResource(
    [`${cacheScope}-project`, entry.repo_id],
    async (signal) => {
      const [project, challenges] = await Promise.all([
        api.getProject(entry.repo_id, signal),
        api.getProjectQueues(entry.repo_id),
      ]);
      return { project, challenges };
    },
    { enabled: Boolean(entry.repo_id) },
  );
  const project = resource.data?.project;
  // Every link appears exactly once; YouTube videos are already embedded in the details.
  const urlFields = (project?.template ?? []).flatMap((field) => {
    const isUrlField =
      !field.project_video && (field.judging_link || field.validation?.text_condition === "url");
    const href = isUrlField ? externalUrlHref(String(project?.responses[field.key] ?? "")) : null;
    return href && !youtubeEmbedUrl(href)
      ? [{ key: field.key, label: textForDisplay(field.label, language), href }]
      : [];
  });
  const links = [
    { label: "GitHub", href: project?.githubUrl ?? entry.repo_github_url },
    { label: t("projectDemoLink"), href: project?.demoUrl ?? entry.repo_demo_url },
  ]
    .filter(
      (link): link is { label: string; href: string } =>
        Boolean(link.href) && !youtubeEmbedUrl(link.href ?? ""),
    )
    .concat(urlFields)
    .filter((link, i, all) => all.findIndex((other) => other.href === link.href) === i);
  const projectLink = { label: t("projectPage"), href: projectHref(entry.repo_id) };
  return { resource, project, projectLink, links, urlFieldKeys: urlFields.map(({ key }) => key) };
}

/** The evaluation window follows so it ends up in front. */
function openProjectLink(
  event: React.MouseEvent<HTMLAnchorElement>,
  href: string,
  onExternalOpen?: () => void,
) {
  if (!onExternalOpen) return;
  event.preventDefault();
  window.open(href, "_blank", "noopener,noreferrer");
  onExternalOpen();
}

export function ProjectLinks({
  entry,
  projectLink,
  links,
  onExternalOpen,
  className,
}: {
  entry: QueueEntry;
  projectLink: ProjectLink;
  links: ProjectLink[];
  onExternalOpen?: () => void;
  className?: string;
}) {
  const { t } = useLocale();
  return (
    <nav
      aria-label={t("projectLinks")}
      className={cn(
        "flex flex-wrap items-center gap-x-(--space-within-section) gap-y-1 text-sm",
        className,
      )}
    >
      {[projectLink, ...links].map((link) => (
        <a
          key={link.href}
          {...(link === projectLink ? judgingAnchor(JUDGING_ANCHORS.openProject, entry.id) : {})}
          href={link.href}
          target="_blank"
          rel="noreferrer"
          className="text-primary inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline"
          onClick={(event) => openProjectLink(event, link.href, onExternalOpen)}
        >
          {link.label}
          <ArrowSquareOutIcon aria-hidden="true" className="size-3.5" />
          <NewTabNote />
        </a>
      ))}
    </nav>
  );
}

const SHORT_ANSWER = 60;

/** A choice or a few words reads as a fact; anything longer is something to read. */
function isShort(field: TemplateField, project: NativeProject): boolean {
  const value = project.responses[field.key];
  if (field.project_video || project.files?.some((file) => file.fieldKey === field.key))
    return false;
  return (
    Array.isArray(value) || (String(value).length <= SHORT_ANSWER && !String(value).includes("\n"))
  );
}

const isMedia = (field: TemplateField, project: NativeProject) =>
  Boolean(field.project_video) ||
  Boolean(
    project.files?.some(
      (file) => file.fieldKey === field.key && file.mimeType.startsWith("image/"),
    ),
  );

/** Everything the team wrote: what it is, how it looks, the facts and then the long answers. */
export function ProjectPanel({ entry }: { entry: QueueEntry }) {
  const { t, language } = useLocale();
  const { useProjectActivity } = useJudgingSource();
  const { resource, project, urlFieldKeys } = useEntryProject(entry);
  const activity = useProjectActivity(entry.repo_id);
  if (resource.error)
    return (
      <ContextualError
        message={apiErrorText(resource.error, t, t("couldNotLoadProject"))}
        error={resource.error}
        onRetry={resource.reload}
      />
    );
  if (!project)
    return (
      <SkeletonRegion>
        <SkeletonRows rows={4} />
      </SkeletonRegion>
    );
  const description = projectDescriptionField(project.template);
  const about = String(
    (description && project.responses[description.key]) || project.description || "",
  );
  const shown = language ?? "en";
  const fields = answeredFields(project).filter(
    (field) => field.key !== description?.key && !urlFieldKeys.includes(field.key),
  );
  const media = fields.filter((field) => isMedia(field, project));
  const facts = fields.filter((field) => isShort(field, project));
  const answers = fields.filter((field) => !media.includes(field) && !facts.includes(field));
  const challenges = resource.data?.challenges ?? [];
  // Every challenge sharing the room's queue is being judged now.
  const nowGroup = challenges.find((row) => row.id === entry.challenge_id)?.queue_group_id;
  const isNow = (row: { id: number; queue_group_id?: number | null }) =>
    row.id === entry.challenge_id || (nowGroup != null && row.queue_group_id === nowGroup);
  return (
    <div
      {...judgingAnchor(JUDGING_ANCHORS.project, entry.id)}
      className="max-w-prose space-y-(--page-section-gap) pb-4"
    >
      {about && (
        <div className="text-base">
          <ProjectText text={about} projectName={project.name} />
        </div>
      )}
      {media.map((field) => (
        <ProjectAnswer key={field.key} project={project} field={field} language={shown} />
      ))}
      <PropertyList fold={false} title={t("projectDetailsTitle")}>
        {facts.map((field) => (
          <Property key={field.key} label={textForDisplay(field.label, shown)}>
            <ProjectAnswer project={project} field={field} language={shown} />
          </Property>
        ))}
        {challenges.length > 0 && (
          <Property label={t("judgingChallenges")}>
            {[...challenges]
              .sort((a, b) => Number(isNow(b)) - Number(isNow(a)))
              .map((challenge) => challenge.title)
              .join(", ")}
          </Property>
        )}
        {activity && (
          <Property label="GitHub">
            {[
              `${activity.commits} ${t("githubCommits")}`,
              `${activity.pullRequests} ${t("githubPullRequests")}`,
              activity.merged > 0 && `${activity.merged} ${t("githubMerged")}`,
            ]
              .filter(Boolean)
              .join(", ")}
          </Property>
        )}
      </PropertyList>
      {answers.map((field) => (
        <section key={field.key} className="space-y-(--space-related)">
          <h4 className="type-subheading text-balance">{textForDisplay(field.label, shown)}</h4>
          <div className="text-sm wrap-anywhere text-pretty">
            <ProjectAnswer project={project} field={field} language={shown} />
          </div>
        </section>
      ))}
    </div>
  );
}

export function EntryLinks({
  entry,
  onExternalOpen,
}: {
  entry: QueueEntry;
  onExternalOpen?: () => void;
}) {
  const { projectLink, links } = useEntryProject(entry);
  return (
    <ProjectLinks
      entry={entry}
      projectLink={projectLink}
      links={links}
      onExternalOpen={onExternalOpen}
    />
  );
}
