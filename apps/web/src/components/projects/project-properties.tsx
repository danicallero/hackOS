"use client";

import { type JudgingWish, judgingWishOptions } from "@hackos/shared/judging-wish";
import { PropertyList, SelectProperty, TextProperty } from "@/components/common/property-list";
import { api } from "@/lib/api";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { invalidateProjectReads, type NativeProject, nativeProjects } from "@/lib/native-projects";

type Changes = {
  name?: string;
  presentationTimingPreference?: JudgingWish;
  githubUrl?: string | null;
};

/**
 * H18, H21: only what can be changed; the header already says the name. The team also sees the
 * time it asked for once it is fixed (H20).
 */
export function ProjectProperties({
  project,
  staff,
  stacked,
  onSaved,
}: {
  project: NativeProject;
  staff: boolean;
  /** For a column too narrow to edit beside the label. */
  stacked?: boolean;
  onSaved: (changes: Changes) => void;
}) {
  const { t, language } = useLocale();
  const wish = staff && !project.canEdit ? undefined : project.judgingWish;
  if (!project.canEdit && !wish) return null;
  async function patch({ githubUrl, ...changes }: Changes) {
    if (staff)
      await api.patch(`/api/repos/${project.id}`, {
        ...changes,
        ...(githubUrl === undefined ? {} : { githubUrl }),
      });
    else await nativeProjects.update(project.id, changes);
    invalidateProjectReads(project.id);
    onSaved(githubUrl === undefined ? changes : { ...changes, githubUrl });
  }
  return (
    <PropertyList title={t("projectProperties")} stacked={stacked}>
      {project.canEdit && (
        <TextProperty
          label={t("projectNameLabel")}
          value={project.name}
          maxLength={200}
          required
          onSave={(name) => patch({ name })}
        />
      )}
      {wish && (
        <SelectProperty
          label={t("judgingWish")}
          value={project.presentationTimingPreference}
          options={judgingWishOptions(wish.times, t, (instant) =>
            formatEventDate(instant, language, "clock"),
          )}
          disabled={!wish.canEdit}
          hint={t(wish.drawn ? "judgingWishDrawn" : "judgingWishHint")}
          onSave={(value) => patch({ presentationTimingPreference: value as JudgingWish })}
        />
      )}
      {staff && project.canEdit && (
        <TextProperty
          label={t("projectGithubUrlField")}
          value={project.githubUrl}
          onSave={(githubUrl) => patch({ githubUrl })}
        />
      )}
    </PropertyList>
  );
}
