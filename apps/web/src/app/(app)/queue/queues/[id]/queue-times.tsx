"use client";

import Link from "next/link";
import { MobileFacts } from "@/components/common/mobile-row";
import { PageSection } from "@/components/common/page-section";
import { Property, PropertyList } from "@/components/common/property-list";
import { TrackTiming } from "@/components/projects/track-timing";
import {
  ChallengeTimes,
  QUEUE_PROPERTIES,
  useConfiguredTimes,
} from "@/components/queue/queue-times";
import { useLocale } from "@/lib/i18n";
import type { QueueGroup } from "@/lib/queue";

/** H39, H46: the times belong to each challenge, so a shared queue only shows what it applies. */
export function QueueTimes({ queue, onSaved }: { queue: QueueGroup; onSaved: () => void }) {
  const { t } = useLocale();
  const configured = useConfiguredTimes();
  const title = t("queueTimesTitle");
  return (
    <PageSection prominent title={title}>
      <PropertyList title={title} fold={false} className={QUEUE_PROPERTIES}>
        {queue.shared
          ? configured(queue, { shared: true }).map(({ id, label, value, hint }) => (
              <Property key={id} label={label} hint={hint}>
                {value}
              </Property>
            ))
          : queue.challenges.map((challenge) => (
              <ChallengeTimes
                key={challenge.id}
                challengeId={challenge.id}
                times={queue}
                onSaved={onSaved}
              />
            ))}
      </PropertyList>
    </PageSection>
  );
}

/** In a shared queue each challenge has its own times, edited here. */
export function QueueChallenges({
  challenges,
  shared,
  onSaved,
}: {
  challenges: QueueGroup["challenges"];
  shared: boolean;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const configured = useConfiguredTimes();
  return (
    <PageSection prominent title={t("challengesInThisQueue")}>
      <ul className="divide-border divide-y">
        {challenges.map((challenge) => (
          <li key={challenge.id} className="flex items-center gap-2 py-3 text-sm">
            <div className="min-w-0 flex-1 space-y-1">
              <Link
                href={`/challenges/${challenge.id}`}
                className="block truncate hover:text-foreground hover:underline"
              >
                {challenge.title}
              </Link>
              {shared && <MobileFacts items={configured(challenge)} />}
            </div>
            {shared && (
              <TrackTiming
                challengeId={challenge.id}
                challengeTitle={challenge.title}
                onSaved={onSaved}
              />
            )}
          </li>
        ))}
      </ul>
    </PageSection>
  );
}
