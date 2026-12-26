"use client";

import { Hint } from "@/components/ui/hint";
import { useServerResource } from "@/hooks/use-server-resource";
import { eventMoment } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { getQueueSettings } from "@/lib/queue";

/** H29, H38: whoever prepares the queues knows that the teams do not see them yet. */
export function QueuePlacesHint({ judged }: { judged: boolean }) {
  const { t, language } = useLocale();
  const { data } = useServerResource(["queue-settings"], getQueueSettings);
  if (!data) return null;
  const startsAt = data.schedule_start_at;
  if (startsAt ? Date.parse(startsAt) <= Date.now() : judged) return null;
  if (!startsAt) return <Hint>{t("queuePlacesShownAtFirstCall")}</Hint>;
  const { day, clock } = eventMoment(language);
  return <Hint>{t("queuePlacesShownAt", { day: day(startsAt), time: clock(startsAt) })}</Hint>;
}
