"use client";

import {
  type JudgingWish,
  type JudgingWishState,
  judgingWishOptions,
  judgingWishText,
  msUntilOpens,
  showsJudgingWish,
} from "@hackos/shared/judging-wish";
import { useEffect, useState } from "react";
import {
  Property,
  PropertyList,
  SelectProperty,
  TextProperty,
} from "@/components/common/property-list";
import { api } from "@/lib/api";
import { eventMoment } from "@/lib/datetime";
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
  onSaved,
}: {
  project: NativeProject;
  staff: boolean;
  onSaved: (changes: Changes) => void;
}) {
  const { t } = useLocale();
  const wish =
    project.judgingWish &&
    !(staff && !project.canEdit) &&
    showsJudgingWish(project.judgingWish, project.presentationTimingPreference)
      ? project.judgingWish
      : undefined;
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
    <PropertyList title={t("projectProperties")} stacked>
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
        <JudgingWishProperty
          project={project}
          initial={wish}
          onSave={(presentationTimingPreference) => patch({ presentationTimingPreference })}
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

/** H20 */
function JudgingWishProperty({
  project,
  initial,
  onSave,
}: {
  project: NativeProject;
  initial: JudgingWishState;
  onSave: (wish: JudgingWish) => Promise<void>;
}) {
  const { t, language } = useLocale();
  const [wish, setWish] = useState(initial);
  useEffect(() => setWish(initial), [initial]);
  useEffect(() => {
    if (!wish.opensAt) return;
    let active = true;
    const timer = setTimeout(
      () => {
        nativeProjects
          .get(project.id)
          .then(({ judgingWish }) => active && judgingWish && setWish(judgingWish))
          // A new state sets the timer again, so a failed read is retried instead of staying closed.
          .catch(() => active && setWish((current) => ({ ...current })));
      },
      msUntilOpens(wish.opensAt, Date.now()),
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [wish, project.id]);

  const moment = eventMoment(language);
  const { label, hint, firstOnly } = judgingWishText(wish, t, moment);
  const options = judgingWishOptions(wish.times, t, moment.clock);
  if (wish.opensAt) {
    const saved = options.find(
      ({ value }) => value !== "no_preference" && value === project.presentationTimingPreference,
    );
    return (
      <Property label={label} hint={t("judgingWishHint")}>
        <div>
          {saved && <p>{saved.name}</p>}
          <p>{hint}</p>
        </div>
      </Property>
    );
  }
  return (
    <SelectProperty
      label={label}
      value={project.presentationTimingPreference}
      options={options}
      disabled={!wish.canEdit}
      hint={wish.allBefore ? t("judgingWishHint") : hint}
      note={wish.allBefore ? hint : firstOnly}
      onSave={(value) => onSave(value as JudgingWish)}
    />
  );
}
