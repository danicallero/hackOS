import {
  type JudgingWish,
  judgingWishOptions,
  judgingWishText,
  msUntilOpens,
  showsJudgingWish,
} from "@hackos/shared/judging-wish";
import { useEffect, useState } from "react";
import { InfoRow, SectionFooter, Separator } from "@/components/native-ui";
import { PickRow } from "@/components/pick-row";
import { apiFetch } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-reason";
import { apiMutation } from "@/lib/api-mutation";
import { eventMoment } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { type NativeProject, parseNativeProject } from "@/lib/projects";
import { showFailure } from "@/lib/show-failure";
import { colors, space } from "@/theme";

/** H20: when the team would like to present. It stays open after submitting, until the draw. */
export function ProjectJudgingWish({
  project,
  first = false,
}: {
  project: NativeProject;
  /** No row above it in its list. */
  first?: boolean;
}) {
  const { t, language } = useLocale();
  const [wish, setWish] = useState<JudgingWish>(
    project.presentationTimingPreference ?? "no_preference",
  );
  const [saving, setSaving] = useState(false);
  const [state, setState] = useState(project.judgingWish);
  useEffect(() => setState(project.judgingWish), [project.judgingWish]);
  useEffect(() => {
    if (!state?.opensAt) return;
    let active = true;
    const timer = setTimeout(
      () => {
        apiFetch<unknown>(`/api/me/projects/${project.id}`)
          .then((read) => active && setState(parseNativeProject(read).judgingWish))
          // A new state sets the timer again, so a failed read is retried instead of staying closed.
          .catch(() => active && setState((current) => current && { ...current }));
      },
      msUntilOpens(state.opensAt, Date.now()),
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [state, project.id]);
  if (!state || !showsJudgingWish(state, wish)) return null;
  const moment = eventMoment(language);
  const { label, hint, firstOnly } = judgingWishText(state, t, moment);
  const options = judgingWishOptions(state.times, t, moment.clock);
  const chosen = options.find((option) => option.value === wish) ?? options[0];

  async function choose(next: JudgingWish) {
    if (next === wish) return;
    setSaving(true);
    try {
      await apiMutation(
        `/api/me/projects/${project.id}`,
        { presentationTimingPreference: next },
        "PATCH",
      );
      setWish(next);
    } catch (cause) {
      showFailure(cause, apiErrorText(cause, t, t("changesNotSaved")), () => void choose(next));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {first ? null : <Separator trailingInset={space.lg} />}
      {state.canEdit ? (
        <PickRow
          label={label}
          detail={chosen.range ?? undefined}
          value={chosen.name}
          saving={saving}
          options={options.map((option) => ({
            id: option.value,
            title: option.label,
            selected: option.value === wish,
          }))}
          onSelect={(id) => {
            const next = options.find((option) => option.value === id);
            if (next) void choose(next.value);
          }}
        />
      ) : (
        <InfoRow label={label} value={chosen.name} />
      )}
      {hint ? (
        <SectionFooter color={colors.washSecondaryLabel}>
          {firstOnly ? `${firstOnly} ${hint}` : hint}
        </SectionFooter>
      ) : null}
    </>
  );
}
