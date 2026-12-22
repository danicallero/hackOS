"use client";

import { formatDateRangeInZone } from "@hackos/shared/event-time";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/csr/ArrowRight";
import Link from "next/link";
import { EventLockup } from "@/components/common/brand";
import { SkeletonRegion } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { BRAND_EVENT_LOCKUP } from "@/lib/brand-artwork";
import { formatDurationMinutes, formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { LOCALE_CODES } from "@/lib/locale";
import type { PublicEvent } from "./public-types";
import { EventTimer, useEventPhase } from "./timer";

export interface HeroAction {
  href: string;
  label: string;
}

/** Alone on the page, it fills the window. */
const HERO_BAND = "flex flex-col justify-center bg-band text-band-foreground only:flex-1";
export const LANDING_WRAP = "mx-auto w-full max-w-7xl px-4 sm:px-6";
const HERO_INTRO = "flex flex-col items-center pt-16 text-center sm:pt-24";
const HERO_FACTS =
  "mt-16 grid grid-cols-1 gap-(--space-within-section) pb-12 sm:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] sm:pb-16";
const FACT = "border-t-2 border-current pt-3";
const HERO_TITLE = "font-display text-4xl font-normal sm:text-6xl";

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
  const name = event.name ?? "hackOS";
  return (
    <section className={HERO_BAND}>
      <div className={LANDING_WRAP}>
        <div className={HERO_INTRO}>
          <h1 className={`max-w-full text-balance wrap-break-word ${HERO_TITLE}`}>
            {name === BRAND_EVENT_LOCKUP.label ? (
              <EventLockup className="h-auto w-[min(80vw,48rem)]" />
            ) : (
              name
            )}
          </h1>
          {event.tagline && (
            <p className="mt-6 max-w-2xl text-pretty text-lg sm:text-xl">{event.tagline}</p>
          )}
          {actions.length > 0 && (
            <div className="mt-8 flex w-full flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
              {actions.map(({ href, label }, index) => (
                <Button
                  key={href}
                  size="lg"
                  variant={index === 0 ? "default" : "outline"}
                  className="h-auto min-h-control-lg max-w-full whitespace-normal"
                  asChild
                >
                  <Link href={href}>
                    {label}
                    {index === 0 && <ArrowRightIcon aria-hidden="true" className="size-4" />}
                  </Link>
                </Button>
              ))}
            </div>
          )}
        </div>
        <EventFacts event={event} applicationsCloseAt={applicationsCloseAt} />
      </div>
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
          </a>
        ) : (
          event.venueName
        ),
    },
    // Before the start the clock does not tick, so the span reads as a length, not a stopped timer.
    {
      label: t("hackingWindow"),
      value: phase.kind === "hacking-frozen" && formatDurationMinutes(phase.ms / 60_000, t),
    },
    {
      label: t("applicationsClose"),
      value: formatEventDate(applicationsCloseAt, language, "dateTime", event.timezone),
    },
  ].filter((fact) => fact.value);
  const ticking = phase.kind !== "none" && phase.kind !== "hacking-frozen";
  if (!ticking && facts.length === 0) return <div className="pb-16 sm:pb-24" />;
  return (
    <dl className={HERO_FACTS}>
      {ticking && (
        <div className={`${FACT} sm:col-span-2`}>
          <dt className="text-sm">{phase.label}</dt>
          <dd className="mt-1">
            <EventTimer
              endsAt={phase.target}
              className="font-mono text-4xl font-semibold tabular-nums sm:text-5xl"
            />
          </dd>
        </div>
      )}
      {facts.map(({ label, value }) => (
        <div key={label} className={FACT}>
          <dt className="text-sm">{label}</dt>
          <dd className="mt-1 text-xl font-semibold wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function LandingSkeleton() {
  return (
    <SkeletonRegion className={HERO_BAND}>
      <div className={LANDING_WRAP}>
        <div className={HERO_INTRO}>
          <div className={`w-full ${HERO_TITLE}`}>
            <Skeleton className="mx-auto h-[1lh] w-4/5 max-w-3xl" />
          </div>
          <Skeleton className="mt-6 h-[1lh] w-3/5 max-w-md text-lg sm:text-xl" />
          <Skeleton className="mt-8 h-control-lg w-full rounded-full sm:w-44" />
        </div>
        <div className={HERO_FACTS}>
          {["when", "where", "duration"].map((fact) => (
            <div key={fact} className={FACT}>
              <Skeleton className="h-[1lh] w-24 text-sm" />
              <Skeleton className="mt-1 h-[1lh] w-48 max-w-full text-xl" />
            </div>
          ))}
        </div>
      </div>
    </SkeletonRegion>
  );
}
