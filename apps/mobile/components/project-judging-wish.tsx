import { type JudgingWish, judgingWishOptions } from "@hackos/shared/judging-wish";
import { useState } from "react";
import { InfoRow, Section } from "@/components/native-ui";
import { PickRow } from "@/components/pick-row";
import { apiErrorText } from "@/lib/api-error-reason";
import { apiMutation } from "@/lib/api-mutation";
import { formatEventTime } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import type { NativeProject } from "@/lib/projects";
import { showFailure } from "@/lib/show-failure";

/** H20: when the team would like to present. It stays open after submitting, until the draw. */
export function ProjectJudgingWish({ project }: { project: NativeProject }) {
  const { t, language } = useLocale();
  const [wish, setWish] = useState<JudgingWish>(
    project.presentationTimingPreference ?? "no_preference",
  );
  const [saving, setSaving] = useState(false);
  const state = project.judgingWish;
  if (!state) return null;
  const options = judgingWishOptions(state.times, t, (instant) =>
    formatEventTime(instant, language, { hour: "2-digit", minute: "2-digit" }),
  );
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
    <Section footer={t(state.drawn ? "judgingWishDrawn" : "judgingWishHint")}>
      {state.canEdit ? (
        <PickRow
          icon="clock"
          label={t("judgingWish")}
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
        <InfoRow
          icon="clock"
          label={t(state.drawn ? "judgingWishAsked" : "judgingWish")}
          value={chosen.label}
        />
      )}
    </Section>
  );
}
