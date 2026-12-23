"use client";

import { ClockCountdownIcon } from "@phosphor-icons/react/dist/csr/ClockCountdown";
import { EmptyState } from "@/components/common/empty-state";
import { PageSection } from "@/components/common/page-section";
import { ChallengeCard } from "@/components/public/challenge-card";
import { SponsorGrid } from "@/components/public/sponsor-grid";
import { Surface } from "@/components/ui/surface";
import { useLocale } from "@/lib/i18n";
import type {
  PublicAnnouncement,
  PublicChallenge,
  PublicEvent,
  PublicSponsor,
} from "./public-types";
import { EventPhaseDisplay, useEventPhase } from "./timer";

/** H41/H45/H47: the event overview owns event information; program and inbox keep their own views. */
export function HomeOverview({
  event,
  screenAnnouncements,
  challenges,
  sponsors,
  collaborators = [],
}: {
  event: PublicEvent;
  screenAnnouncements: PublicAnnouncement[];
  challenges: PublicChallenge[];
  sponsors: PublicSponsor[];
  collaborators?: PublicSponsor[];
}) {
  const { t } = useLocale();
  const phase = useEventPhase(event);
  return (
    <div className="space-y-(--page-section-gap)">
      {phase.kind !== "none" && (
        <section className="flex items-start gap-4 py-2" aria-label={phase.label}>
          <ClockCountdownIcon
            aria-hidden="true"
            className="mt-1 size-6 shrink-0 text-muted-foreground"
          />
          <div className="min-w-0">
            <EventPhaseDisplay
              phase={phase}
              labelClassName="type-section-title"
              className="mt-4 block font-mono type-figure text-4xl [word-spacing:-0.3em] sm:text-6xl"
            />
          </div>
        </section>
      )}
      {screenAnnouncements.length > 0 && (
        <PageSection prominent title={t("publicAnnouncements")}>
          <div className="grid gap-4 md:grid-cols-2">
            {screenAnnouncements.map((item) => (
              <Surface as="article" padding="compact" key={item.id}>
                <h3 className="type-subheading">{item.title}</h3>
                <p className="mt-1 whitespace-pre-wrap text-pretty text-sm text-muted-foreground">
                  {item.body}
                </p>
              </Surface>
            ))}
          </div>
        </PageSection>
      )}
      <div className="grid items-start gap-x-(--column-gap) gap-y-(--page-section-gap) 2xl:grid-cols-2">
        <PageSection prominent title={t("challengesAndPrizes")}>
          {challenges.length ? (
            <div className="grid auto-rows-fr gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-2">
              {challenges.map((challenge) => (
                <ChallengeCard key={challenge.id} challenge={challenge} />
              ))}
            </div>
          ) : (
            <EmptyState art="challenges" inline title={t("challengesPending")} />
          )}
        </PageSection>
        <PageSection prominent title={t("sponsors")}>
          {sponsors.length ? (
            <SponsorGrid sponsors={sponsors} boxed className="2xl:grid-cols-2" />
          ) : (
            <EmptyState art="shop" inline title={t("sponsorsPending")} />
          )}
        </PageSection>
      </div>
      {collaborators.length > 0 && (
        <PageSection prominent title={t("collaborators")}>
          <SponsorGrid sponsors={collaborators} />
        </PageSection>
      )}
    </div>
  );
}
