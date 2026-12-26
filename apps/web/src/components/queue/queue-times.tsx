"use client";

import { intlLocales } from "@hackos/shared/intl";
import { TrackTiming } from "@/components/projects/track-timing";
import { useLocale } from "@/lib/i18n";

/** The configured times, never the measured ones (H39). */
export interface ConfiguredTimes {
  presentationSeconds: number;
  preparationSeconds: number;
}

/** One label width for the property lists stacked on the queue page, so their values line up. */
export const QUEUE_PROPERTIES = "[&_dt]:min-w-40";

export function useMinutes() {
  const { t, language } = useLocale();
  return (minutes: number) =>
    t("judgingMinutes", {
      minutes: minutes.toLocaleString(intlLocales(language), { maximumFractionDigits: 1 }),
    });
}

/** The two times under the same names on every screen. */
export function useConfiguredTimes() {
  const { t } = useLocale();
  const minutes = useMinutes();
  return (times: ConfiguredTimes, { shared = false } = {}) => [
    {
      id: "presentation",
      label: t("presentationTime"),
      value: minutes(times.presentationSeconds / 60),
      hint: t(shared ? "hintPresentationTimeShared" : "hintPresentationTime"),
    },
    {
      id: "preparation",
      label: t("preparationTime"),
      value: minutes(times.preparationSeconds / 60),
      hint: t(shared ? "hintPreparationTimeShared" : "hintPreparationTime"),
    },
  ];
}

/** Rows of a `PropertyList` that open the one editor of a challenge's times. */
export function ChallengeTimes({
  challengeId,
  times,
  onSaved,
}: {
  challengeId: number;
  times: ConfiguredTimes;
  onSaved: () => void;
}) {
  const configured = useConfiguredTimes();
  return <TrackTiming challengeId={challengeId} properties={configured(times)} onSaved={onSaved} />;
}
