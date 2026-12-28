"use client";

import { projectPrizes } from "@hackos/shared/project-prizes";
import { FolderIcon } from "@phosphor-icons/react/dist/csr/Folder";
import Link from "next/link";
import { AvatarStack } from "@/components/common/avatar-stack";
import { WinnerBadge } from "@/components/common/winner-badge";
import { surfaceVariants } from "@/components/ui/surface";
import { HoverHint } from "@/components/ui/tooltip";
import { textForDisplay } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import type { NativeProject } from "@/lib/native-projects";
import { projectCoverUrl } from "@/lib/project-assets";
import { projectSummary } from "@/lib/project-text";
import { cn } from "@/lib/utils";

export const GALLERY_GRID =
  "grid auto-rows-fr grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-(--space-within-section)";

const NAMED_MEMBERS = 4;

/** H18, H60. The grid gives every card the height of the tallest, and the team stays at the foot. */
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
  const { won, others } = projectPrizes(project);
  const entered = others.map((challenge) => textForDisplay(challenge.title, language)).join(", ");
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
      <HoverHint text={project.name}>
        <h2 className="truncate type-section-title">{project.name}</h2>
      </HoverHint>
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
      <div className="flex min-h-[1lh] flex-col items-start gap-2 text-sm text-muted-foreground">
        {won.map((win) => (
          <WinnerBadge key={win.challengeId} challenge={win.challengeTitle} />
        ))}
        {entered && (
          <p className="wrap-anywhere text-pretty">
            {won.length > 0 ? t("projectAlsoEntered", { challenges: entered }) : entered}
          </p>
        )}
      </div>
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
