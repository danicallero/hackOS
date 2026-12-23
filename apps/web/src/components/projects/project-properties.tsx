"use client";

import { PropertyList, SelectProperty, TextProperty } from "@/components/common/property-list";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { invalidateProjectReads, type NativeProject, nativeProjects } from "@/lib/native-projects";

type Timing = NativeProject["presentationTimingPreference"];
type Changes = { name?: string; presentationTimingPreference?: Timing; githubUrl?: string | null };

/** H18, H21: only while the project can be changed; the header already says its name. */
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
  const { t } = useLocale();
  if (!project.canEdit) return null;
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
      <TextProperty
        label={t("projectNameLabel")}
        value={project.name}
        maxLength={200}
        required
        onSave={(name) => patch({ name })}
      />
      <SelectProperty
        label={t("workGroupTiming")}
        value={project.presentationTimingPreference}
        options={[
          { value: "no_preference", label: t("workGroupTimingNone") },
          { value: "early", label: t("workGroupTimingEarly") },
          { value: "middle", label: t("workGroupTimingMiddle") },
          { value: "late", label: t("workGroupTimingLate") },
        ]}
        onSave={(value) => patch({ presentationTimingPreference: value as Timing })}
      />
      {staff && (
        <TextProperty
          label={t("projectGithubUrlField")}
          value={project.githubUrl}
          onSave={(githubUrl) => patch({ githubUrl })}
        />
      )}
    </PropertyList>
  );
}
