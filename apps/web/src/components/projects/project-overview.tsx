"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { TrophyIcon } from "@phosphor-icons/react/dist/csr/Trophy";
import Link from "next/link";
import { BackLink } from "@/components/common/back-link";
import { PageHeader } from "@/components/common/page-header";
import { Property, PropertyList } from "@/components/common/property-list";
import { KeyFacts, RecordLayout } from "@/components/common/record-layout";
import { StatusBadge } from "@/components/common/status-badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { textForDisplay } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import type { NativeProject } from "@/lib/native-projects";
import { projectAssetUrl } from "@/lib/project-assets";
import { PresentationStatus } from "./presentation-status";
import { ProjectAnswers } from "./project-answers";
import { projectGallery } from "./project-carousel";
import { ProjectTeam } from "./project-team";

/**
 * T2 header of a project record (docs/ui-standard.md §1; H18, H20, H21): the
 * way back, the name and one state, the edition as a key fact.
 */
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
        <Avatar size="lg" className="rounded-surface" aria-hidden="true">
          <AvatarImage src={image ?? undefined} alt="" crossOrigin="use-credentials" />
          <AvatarFallback className="rounded-surface bg-primary text-primary-foreground">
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
 * H18/H20/H21: one reading record for gallery, team, staff and the judging
 * demo. The answers fill the main column; team, challenges and links are the
 * record's properties. `asideExtra` follows the properties; `footer` closes the
 * main column, so a destructive action never sits above the answers on mobile.
 */
export function ProjectRecord({
  project,
  header,
  review,
  showQueue = false,
  asideExtra,
  footer,
}: {
  project: NativeProject;
  header: React.ReactNode;
  review?: React.ReactNode;
  showQueue?: boolean;
  asideExtra?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const { t, language } = useLocale();
  const cover = projectGallery(project.files)?.images[0];
  const coverUrl = cover && projectAssetUrl(cover.thumbnailUrl ?? cover.url);
  const ambient = coverUrl
    ? { urls: [coverUrl], active: coverUrl, crossOrigin: "use-credentials" as const }
    : undefined;
  return (
    <RecordLayout
      wide
      backdrop={{ ambient }}
      header={header}
      aside={
        <div className="space-y-(--page-section-gap)">
          <ProjectProperties project={project} showQueue={showQueue} />
          {asideExtra}
        </div>
      }
    >
      {review}
      {project.winners?.length ? (
        <div className="flex flex-wrap gap-2">
          {project.winners.map((winner) => (
            <StatusBadge
              key={winner.challengeId}
              tone="success"
              icon={<TrophyIcon aria-hidden="true" />}
            >
              {winner.challengeTitle}, {t("rankLabel", { rank: winner.rank })}
            </StatusBadge>
          ))}
        </div>
      ) : null}
      <ProjectAnswers
        project={project}
        language={language}
        descriptionLabel={t("projectDescriptionFieldLabel")}
      />
      {footer}
    </RecordLayout>
  );
}

function ProjectProperties({ project, showQueue }: { project: NativeProject; showQueue: boolean }) {
  const { t, language } = useLocale();
  const members = project.members.filter((member) => member.status !== "declined" && member.name);
  const links = [
    { label: t("demoUrlLabel"), href: project.demoUrl },
    { label: t("githubUrlLabel"), href: project.githubUrl },
  ].filter((link): link is { label: string; href: string } => Boolean(link.href));
  return (
    <PropertyList title={t("projectDetailsTitle")} stacked>
      <Property label={t("surfaceTeam")}>
        {members.length > 0 && <ProjectTeam members={members} />}
      </Property>
      <Property label={t(project.challenges.length === 1 ? "challenge" : "challenges")}>
        {project.challenges.length > 0 && (
          <ul className="min-w-0 flex-1 space-y-2">
            {project.challenges.map((challenge) => (
              <li key={challenge.id} className="space-y-1">
                <Link
                  href={`/challenge/${challenge.id}`}
                  className="font-medium wrap-anywhere hover:underline"
                >
                  {textForDisplay(challenge.title, language)}
                </Link>
                {showQueue && (
                  <PresentationStatus
                    status={challenge.status ?? null}
                    position={challenge.position ?? null}
                    etaMinutes={challenge.etaMinutes ?? null}
                    assignedRoomName={challenge.assignedRoomName}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </Property>
      {links.length > 0 && (
        <Property label={t("linksLabel")}>
          <ul className="space-y-1">
            {links.map((link) => (
              <li key={link.label}>
                <a
                  href={link.href}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-(--space-related) hover:underline"
                >
                  {link.label}
                  <ArrowSquareOutIcon aria-hidden="true" className="size-3.5 shrink-0" />
                </a>
              </li>
            ))}
          </ul>
        </Property>
      )}
    </PropertyList>
  );
}
