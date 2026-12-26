import {
  type JudgingWish,
  judgingWishOptions,
  judgingWishText,
  msUntilOpens,
} from "@hackos/shared/judging-wish";
import { useEffect, useState } from "react";
import { InfoRow, Section } from "@/components/native-ui";
import { PickRow } from "@/components/pick-row";
import { apiFetch } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-reason";
import { apiMutation } from "@/lib/api-mutation";
import { formatEventTime } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { type NativeProject, parseNativeProject } from "@/lib/projects";
import { showFailure } from "@/lib/show-failure";

/** H20: when the team would like to present. It stays open after submitting, until the draw. */
export function ProjectJudgingWish({ project }: { project: NativeProject }) {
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
  if (!state) return null;
  const clock = (instant: string) =>
    formatEventTime(instant, language, { hour: "2-digit", minute: "2-digit" });
  const { label, hint, firstOnly } = judgingWishText(state, t, {
    clock,
    // Together, some languages put the number first: "9 Sunday".
    day: (instant) =>
      `${formatEventTime(instant, language, { weekday: "long" })} ${formatEventTime(instant, language, { day: "numeric" })}`,
  });
  const options = judgingWishOptions(state.times, t, clock);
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
    <Section footer={firstOnly ? `${firstOnly} ${hint}` : hint}>
      {state.canEdit ? (
        <PickRow
          icon="clock"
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
        <InfoRow icon="clock" label={label} value={chosen.name} />
      )}
    </Section>
  );
}
