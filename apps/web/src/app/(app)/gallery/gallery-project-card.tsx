"use client";

import { FolderIcon } from "@phosphor-icons/react/dist/csr/Folder";
import { TrophyIcon } from "@phosphor-icons/react/dist/csr/Trophy";
import Link from "next/link";
import { AvatarStack } from "@/components/common/avatar-stack";
import { StatusBadge } from "@/components/common/status-badge";
import { surfaceVariants } from "@/components/ui/surface";
import { textForDisplay } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import type { NativeProject } from "@/lib/native-projects";
import { projectCoverUrl } from "@/lib/project-assets";
import { projectSummary } from "@/lib/project-text";
import { cn } from "@/lib/utils";

export const GALLERY_GRID =
  "grid auto-rows-fr grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-(--space-within-section)";

const NAMED_MEMBERS = 4;

/** H18, H60. Each part keeps its lines even when empty, so every card has the same height. */
export function GalleryProjectCard({
  project,
  illustrated,
}: {
  project: NativeProject;
  /** Some project on the page has a photo, so every card keeps the room for one. */
  illustrated: boolean;
}) {
  const { language, t } = useLocale();
  const cover = projectCoverUrl(project.files);
  const won = Boolean(project.winners?.length);
  const [context, ...others] = project.winners?.length
    ? project.winners.map(
        (winner) => `${t("rankLabel", { rank: winner.rank })}, ${winner.challengeTitle}`,
      )
    : project.challenges.map((challenge) => textForDisplay(challenge.title, language));
  const team = project.members
    .filter((member) => member.status === "active")
    // A member may hide their name; the count must not hide a teammate who shows theirs.
    .sort((a, b) => Number(!a.name) - Number(!b.name));
  return (
    <Link
      href={`/gallery/${project.id}`}
      className={cn(
        surfaceVariants(),
        "button-interaction flex min-w-0 flex-col gap-3 transition-colors hover:bg-row-hover focus-outline",
      )}
    >
      <h2 title={project.name} className="truncate type-section-title">
        {project.name}
      </h2>
      {illustrated && (
        <div className="flex aspect-video items-center justify-center overflow-hidden rounded-control bg-muted text-muted-foreground">
          {cover ? (
            // biome-ignore lint/performance/noImgElement: policy-checked assets must avoid optimizer caches.
            <img src={cover} alt="" className="size-full object-cover" />
          ) : (
            <FolderIcon aria-hidden="true" className="size-8" />
          )}
        </div>
      )}
      <p className="line-clamp-2 min-h-[2lh] text-sm text-muted-foreground text-pretty">
        {projectSummary(project.description, project.name)}
      </p>
      <p className="flex min-h-[1lh] items-center gap-(--space-related) text-sm text-muted-foreground">
        {won ? (
          <StatusBadge
            tone="success"
            icon={<TrophyIcon aria-hidden="true" weight="fill" />}
            className="min-w-0"
          >
            <span className="line-clamp-1 wrap-anywhere">{context}</span>
          </StatusBadge>
        ) : (
          <span className="min-w-0 truncate">{context}</span>
        )}
        {others.length > 0 && <span className="shrink-0 tabular-nums">+{others.length}</span>}
      </p>
      <div className="mt-auto flex min-h-10 items-center gap-2">
        <AvatarStack
          nested
          label={t("surfaceTeam")}
          max={NAMED_MEMBERS}
          className="shrink-0"
          people={team.map((member) => ({
            key: member.userId,
            userId: member.userId,
            name: [member.name, member.surname].filter(Boolean).join(" "),
            image: member.photoUrl ?? null,
          }))}
        />
        <span aria-hidden="true" className="min-w-0 wrap-break-word text-sm">
          {team
            .slice(0, NAMED_MEMBERS)
            .map((member) => member.name?.split(" ")[0])
            .filter(Boolean)
            .join(", ")}
        </span>
      </div>
    </Link>
  );
}
