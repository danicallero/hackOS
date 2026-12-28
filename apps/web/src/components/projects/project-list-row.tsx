"use client";

import Link from "next/link";
import { StatusBadge } from "@/components/common/status-badge";
import { surfaceVariants } from "@/components/ui/surface";
import { textForDisplay } from "@/lib/challenges";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import type { NativeProject } from "@/lib/native-projects";
import { projectSummary } from "@/lib/project-text";
import { cn } from "@/lib/utils";

/** H16 */
function coverPhoto(project: NativeProject) {
  for (const field of project.template)
    if (field.kind === "images") {
      const keys = project.responses[field.key];
      const first = Array.isArray(keys) ? keys[0] : undefined;
      const file = project.files?.find((entry) => entry.objectKey === first);
      if (file) return new URL(file.thumbnailUrl ?? file.url, API_URL).toString();
    }
  return null;
}

/** H20 */
export function ProjectListRow({
  project,
  href,
  variant = "surface",
}: {
  project: NativeProject;
  href: string;
  variant?: "surface" | "plain";
}) {
  const { t, language } = useLocale();
  const summary = projectSummary(project.description, project.name);
  const cover = coverPhoto(project);
  const challenges = project.challenges
    .map((challenge) => textForDisplay(challenge.title, language))
    .join(", ");
  const team = project.members
    .filter((member) => member.status === "active" && member.name)
    .map((member) => member.name)
    .join(", ");
  const submitted = project.submissionStatus === "submitted";
  return (
    <Link
      href={href}
      className={cn(
        "hover:bg-row-hover flex min-w-0 items-start gap-4 px-(--inset-surface) py-(--inset-compact) transition-colors focus-inset",
        variant === "surface" && surfaceVariants({ padding: "none" }),
      )}
    >
      {cover && (
        // biome-ignore lint/performance/noImgElement: authenticated API image, not a Next asset
        <img
          src={cover}
          alt=""
          className="bg-muted h-16 w-24 shrink-0 rounded-control object-cover"
        />
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <span className="block truncate type-row-title">{project.name}</span>
        {submitted ? (
          <span className="block text-sm">{t("projectShipped")}</span>
        ) : (
          <StatusBadge>{t("dataStatusDraft")}</StatusBadge>
        )}
        {summary && (
          <p className="text-muted-foreground line-clamp-2 text-sm text-pretty">{summary}</p>
        )}
        {challenges && <p className="truncate type-meta">{challenges}</p>}
        {team && <p className="wrap-break-word type-meta">{team}</p>}
      </div>
    </Link>
  );
}
