"use client";

import { formatDateRangeInZone } from "@hackos/shared/event-time";
import { SkeletonRegion } from "@/components/common/skeletons";
import { LinkButton } from "@/components/ui/link-button";
import { NewTabNote } from "@/components/ui/new-tab-note";
import { Skeleton } from "@/components/ui/skeleton";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { LOCALE_CODES } from "@/lib/locale";
import { cn } from "@/lib/utils";
import type { PublicEvent } from "./public-types";
import { EventTimer, useEventPhase } from "./timer";

export interface HeroAction {
  href: string;
  label: string;
}

export const LANDING_WRAP = "mx-auto w-full max-w-7xl px-4 sm:px-6";
const HERO_INTRO = "py-16 sm:py-24";
const HERO_TITLE = "font-display text-5xl font-normal sm:text-7xl";
const HERO_TAGLINE = "text-muted-foreground mt-4 max-w-2xl text-base text-pretty sm:text-2xl";
const HERO_FACTS = "grid grid-cols-1 gap-(--space-within-section) border-t py-6 sm:grid-cols-2";
const FACT_VALUE = "mt-1 type-section-title";

/** H49: what the event is, when and where, and the one thing to do next. */
export function LandingHero({
  event,
  actions,
  applicationsCloseAt,
}: {
  event: PublicEvent;
  /** The first one is the primary action. */
  actions: HeroAction[];
  applicationsCloseAt: string | null;
}) {
  const { language } = useLocale();
  const tagline = event.taglineI18n?.[language] || event.tagline;
  return (
    <section>
      <div className={HERO_INTRO}>
        <h1 className={`text-balance wrap-break-word ${HERO_TITLE}`}>{event.name ?? "hackOS"}</h1>
        {tagline && <p className={HERO_TAGLINE}>{tagline}</p>}
        {actions.length > 0 && (
          <div className="mt-8 flex flex-wrap gap-3">
            {actions.map(({ href, label }, index) => (
              <LinkButton
                key={href}
                size="lg"
                variant={index === 0 ? "default" : "ghost"}
                className="h-auto min-h-control-lg max-w-full whitespace-normal"
                href={href}
              >
                {label}
              </LinkButton>
            ))}
          </div>
        )}
      </div>
      <EventFacts event={event} applicationsCloseAt={applicationsCloseAt} />
    </section>
  );
}

function EventFacts({
  event,
  applicationsCloseAt,
}: {
  event: PublicEvent;
  applicationsCloseAt: string | null;
}) {
  const { t, language } = useLocale();
  const phase = useEventPhase(event);
  const dates = formatDateRangeInZone(
    event.eventStartsAt ?? event.hackingStartsAt,
    event.eventStartsAt ? event.eventEndsAt : event.hackingEndsAt,
    event.timezone,
    LOCALE_CODES[language],
  );
  const place =
    typeof event.venueLatitude === "number" && typeof event.venueLongitude === "number"
      ? `${event.venueLatitude},${event.venueLongitude}`
      : null;
  const facts = [
    { label: t("colWhen"), value: dates },
    {
      label: t("helpDeskWhere"),
      value:
        event.venueName && place ? (
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4"
          >
            {event.venueName}
            <NewTabNote />
          </a>
        ) : (
          event.venueName
        ),
    },
    {
      label: t("applicationsClose"),
      value: formatEventDate(applicationsCloseAt, language, "dateTime", event.timezone),
    },
  ].filter((fact) => fact.value);
  const ticking = phase.kind !== "none" && phase.kind !== "hacking-frozen";
  if (!ticking && facts.length === 0) return null;
  return (
    <dl
      className={cn(
        HERO_FACTS,
        // Three columns meet the sections' own; a fourth fact splits the row evenly.
        facts.length + Number(ticking) > 3 ? "lg:grid-cols-4" : "lg:grid-cols-3",
      )}
    >
      {ticking && (
        <div>
          <dt className="text-muted-foreground text-sm">{phase.label}</dt>
          <dd className={FACT_VALUE}>
            <EventTimer endsAt={phase.target} className="tabular-nums" />
          </dd>
        </div>
      )}
      {facts.map(({ label, value }) => (
        <div key={label} className="min-w-0">
          <dt className="text-muted-foreground text-sm">{label}</dt>
          <dd className={`${FACT_VALUE} wrap-anywhere`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function LandingSkeleton() {
  return (
    <SkeletonRegion className={LANDING_WRAP}>
      <div className={HERO_INTRO}>
        <div className={HERO_TITLE}>
          <Skeleton className="h-[1lh] w-4/5 max-w-xl" />
        </div>
        <Skeleton className={`${HERO_TAGLINE} h-[1lh] w-3/5`} />
        <Skeleton className="mt-8 h-control-lg w-36 rounded-full" />
      </div>
      <div className={cn(HERO_FACTS, "lg:grid-cols-3")}>
        {["when", "where", "closes"].map((fact) => (
          <div key={fact}>
            <Skeleton className="h-[1lh] w-16 text-sm" />
            <Skeleton className={`${FACT_VALUE} h-[1lh] w-48 max-w-full`} />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}
