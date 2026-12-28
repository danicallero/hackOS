"use client";

import { projectPrizes } from "@hackos/shared/project-prizes";
import Link from "next/link";
import { BackLink } from "@/components/common/back-link";
import { PageHeader } from "@/components/common/page-header";
import { PageSection, RowList } from "@/components/common/page-section";
import { KeyFacts, RecordLayout } from "@/components/common/record-layout";
import { WinnerBadge, WinnerMedal } from "@/components/common/winner-badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { textForDisplay } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import type { NativeProject } from "@/lib/native-projects";
import { projectAssetUrl } from "@/lib/project-assets";
import { MyQueue } from "./my-queue";
import { PresentationStatus } from "./presentation-status";
import { ProjectAnswers } from "./project-answers";
import { ProjectCarousel, projectGallery } from "./project-carousel";
import { ProjectLinks, projectLinkAnswers } from "./project-links";
import { ProjectTeam } from "./project-team";

/** docs/design/ui-standard.md §1; H18, H20, H21 */
export function ProjectRecordHeader({
  name,
  back,
  state,
  edition,
  image,
  primaryAction,
  secondaryActions,
}: {
  name: string;
  back: { href: string; label: string };
  state?: React.ReactNode;
  edition?: string | null;
  image?: string | null;
  primaryAction?: React.ReactNode;
  secondaryActions?: React.ReactNode;
}) {
  return (
    <PageHeader
      context={<BackLink href={back.href} label={back.label} />}
      title={name}
      leading={
        <Avatar className="size-header-mark rounded-surface" aria-hidden="true">
          <AvatarImage src={image ?? undefined} alt="" crossOrigin="use-credentials" />
          <AvatarFallback className="rounded-surface bg-primary text-base text-primary-foreground">
            {name.slice(0, 1).toUpperCase()}
          </AvatarFallback>
        </Avatar>
      }
      state={state}
      meta={edition ? <KeyFacts>{edition}</KeyFacts> : undefined}
      primaryAction={primaryAction}
      secondaryActions={secondaryActions}
    />
  );
}

/**
 * H18/H20/H21. `footer` closes the main column, so a destructive action never sits above the
 * answers on mobile.
 */
export function ProjectRecord({
  project,
  header,
  status,
  properties,
  review,
  showQueue = false,
  asideExtra,
  footer,
}: {
  project: NativeProject;
  header: React.ReactNode;
  /** Opens the side column, and the page on a phone. */
  status?: React.ReactNode;
  /** What the viewer can change without opening the editor. */
  properties?: React.ReactNode;
  review?: React.ReactNode;
  showQueue?: boolean;
  asideExtra?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const { t, language } = useLocale();
  const gallery = projectGallery(project.files);
  const cover = gallery?.images[0];
  const coverUrl = cover && projectAssetUrl(cover.thumbnailUrl ?? cover.url);
  const ambient = coverUrl
    ? { urls: [coverUrl], active: coverUrl, crossOrigin: "use-credentials" as const }
    : undefined;
  const links = projectLinkAnswers(project, language);
  const omitted = links.map((link) => link.key);
  if (gallery) omitted.push(gallery.fieldKey);
  const { won } = projectPrizes(project);
  return (
    <RecordLayout
      wide
      backdrop={{ ambient }}
      header={
        // Over both columns: in one, they would not start level, and a phone puts the side one first.
        <>
          {header}
          {won.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {won.map((win) => (
                <WinnerBadge key={win.challengeId} challenge={win.challengeTitle} />
              ))}
            </div>
          )}
        </>
      }
      aside={
        // Both columns open with a section heading or a box, so they start at the same height.
        <div data-panel-heading="" className="space-y-(--page-section-gap)">
          {showQueue && project.isMember ? (
            <MyQueue projectId={project.id}>{status}</MyQueue>
          ) : (
            status
          )}
          {properties}
          <ProjectFacts
            project={project}
            links={links}
            showQueue={showQueue && !project.isMember}
          />
          {asideExtra}
        </div>
      }
    >
      {review}
      {gallery && <ProjectCarousel fit="contain" images={gallery.images} />}
      <ProjectAnswers
        project={project}
        language={language}
        headings={{
          description: t("projectDescriptionFieldLabel"),
          details: t("projectDetailsTitle"),
        }}
        omitFieldKeys={omitted}
      />
      {footer}
    </RecordLayout>
  );
}

function ProjectFacts({
  project,
  links: answered,
  showQueue,
}: {
  project: NativeProject;
  links: { label: string; href: string }[];
  showQueue: boolean;
}) {
  const { t, language } = useLocale();
  const members = project.members.filter((member) => member.status !== "declined" && member.name);
  const won = new Set(project.winners?.map((winner) => winner.challengeId));
  const links = [
    ...answered,
    { label: t("demoUrlLabel"), href: project.demoUrl },
    { label: t("githubUrlLabel"), href: project.githubUrl },
  ]
    .filter((link): link is { label: string; href: string } => Boolean(link.href))
    .filter((link, index, all) => all.findIndex((other) => other.href === link.href) === index);
  return (
    <>
      {members.length > 0 && (
        <PageSection prominent title={t("surfaceTeam")}>
          <div className="py-1">
            <ProjectTeam members={members} />
          </div>
        </PageSection>
      )}
      {project.challenges.length > 0 && (
        <PageSection
          prominent
          title={t(project.challenges.length === 1 ? "challenge" : "challenges")}
        >
          <RowList>
            {project.challenges.map((challenge) => (
              <div key={challenge.id} className="list-row space-y-2 px-0 py-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <Link
                    href={`/challenge/${challenge.id}`}
                    className="type-row-title block wrap-anywhere hover:underline"
                  >
                    {textForDisplay(challenge.title, language)}
                  </Link>
                  {won.has(challenge.id) && (
                    <>
                      <WinnerMedal className="size-6 shrink-0" />
                      <span className="sr-only">{t("projectWinner")}</span>
                    </>
                  )}
                </div>
                {showQueue && (
                  <PresentationStatus
                    status={challenge.status ?? null}
                    position={challenge.position ?? null}
                    assignedRoomName={challenge.assignedRoomName}
                    assignedRoomNameI18n={challenge.assignedRoomNameI18n}
                  />
                )}
              </div>
            ))}
          </RowList>
        </PageSection>
      )}
      {links.length > 0 && (
        <PageSection prominent title={t("linksLabel")}>
          <ProjectLinks links={links} />
        </PageSection>
      )}
    </>
  );
}
