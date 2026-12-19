"use client";

import { activityKindLabelKey, toActivityKind } from "@hackos/shared/activity-kinds";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/csr/ArrowRight";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { Spinner } from "@/components/common/spinner";
import { mayNeedPlace } from "@/components/home/next-steps";
import { PublicFooter } from "@/components/layout/public-footer";
import { PublicTopBar, syncPublicHeaderHeight } from "@/components/layout/public-top-bar";
import { AppStoreNotice } from "@/components/public/app-store-notice";
import { ChallengeCard } from "@/components/public/challenge-card";
import { HomeOverview } from "@/components/public/home-overview";
import type {
  PublicAnnouncement,
  PublicApplicationForm,
  PublicChallenge,
  PublicEvent,
  PublicSponsor,
} from "@/components/public/public-types";
import { ScheduleLinks } from "@/components/public/schedule-links";
import { SponsorGrid } from "@/components/public/sponsor-grid";
import { EventPhaseDisplay, useEventPhase } from "@/components/public/timer";
import { Button } from "@/components/ui/button";
import { useNow } from "@/hooks/use-now";
import { formatEventDate } from "@/lib/datetime";
import { type Translate, useLocale } from "@/lib/i18n";
import type { PublicScheduleItem } from "@/lib/logistics";
import {
  getPublicAnnouncements,
  getPublicApplications,
  getPublicChallenges,
  getPublicEvent,
  getPublicSchedule,
  getPublicSponsors,
} from "@/lib/public-content";
import { withReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";
import type { Language } from "@/lib/types";

type Content = {
  event: PublicEvent;
  schedule: PublicScheduleItem[];
  sponsors: PublicSponsor[];
  collaborators: PublicSponsor[];
  challenges: PublicChallenge[];
  screenAnnouncements: PublicAnnouncement[];
  openApplications: PublicApplicationForm[];
};

const dateTime = (value: string, timezone: string, language: Language) =>
  formatEventDate(value, language, "dateTime", timezone);

export function PublicPage({ embedded = false }: { embedded?: boolean }) {
  const { language, t } = useLocale();
  // The landing page is worth visiting whether or not you're signed in
  // already (schedule, challenges, sponsors), so its entry point should never
  // read "Log in" to someone who already has a session — send them straight
  // into the app instead of back through the sign-in form.
  const { status, me } = useSessionContext();
  // Someone signed in who already attends (a sponsor, staff, an admitted
  // participant) is not invited to apply; their own forms stay in the app (H12, H55).
  const offerApply = status !== "authenticated" || mayNeedPlace(me);
  const appHref = status === "authenticated" ? "/event" : "/login";
  const appLabel = status === "authenticated" ? t("goToApp") : t("logIn");
  const [content, setContent] = useState<Content | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = useNow(60_000);
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);
  const load = useCallback(async () => {
    try {
      const [
        event,
        schedule,
        sponsorResult,
        challengeResult,
        announcementResult,
        applicationResult,
      ] = await Promise.all([
        getPublicEvent(),
        embedded ? Promise.resolve({ items: [] }) : getPublicSchedule(),
        getPublicSponsors<PublicSponsor>(),
        getPublicChallenges<PublicChallenge>(),
        getPublicAnnouncements<PublicAnnouncement>(),
        embedded
          ? Promise.resolve({ applications: [] })
          : getPublicApplications<PublicApplicationForm>(),
      ]);
      setContent({
        event,
        schedule: schedule.items,
        sponsors: sponsorResult.items.filter((item) => item.kind !== "collaborator"),
        collaborators: sponsorResult.items.filter((item) => item.kind === "collaborator"),
        challenges: challengeResult.items,
        // Only announcements actually being shown on a venue screen right now
        // (H50/H41-H42) belong on the public site — everything else on this
        // feed exists purely for notification delivery, never for display.
        screenAnnouncements: announcementResult.items.filter(
          (item) => item.screenPlacement !== "none",
        ),
        openApplications: applicationResult.applications,
      });
      setError(null);
    } catch {
      setError(tRef.current("publicEventUnavailable"));
    }
    // `t` is read through a ref: a locale change must not refetch the whole page (#1227).
  }, [embedded]);
  useEffect(() => {
    void load();
  }, [load]);
  // The browser tab should read the configured event's name, not a generic
  // product title, once it's loaded.
  useEffect(() => {
    if (!embedded && content?.event.name) document.title = content.event.name;
  }, [content, embedded]);
  const Landmark = embedded ? "div" : "main";
  return (
    <div className="relative min-w-0">
      {!embedded && <PublicTopBar />}
      {!embedded && <AppStoreNotice />}
      {/* Embedded in the app shell, whose canvas is already the page's only <main> (#1172). */}
      <Landmark
        id={embedded ? undefined : "main-content"}
        tabIndex={embedded ? undefined : -1}
        className={embedded ? undefined : "mx-auto max-w-7xl px-4 outline-none sm:px-6"}
      >
        {!content && !error && (
          <div className="grid py-24" role="status" aria-busy="true">
            <div className="mx-auto">
              <Spinner className="size-7" />
              <span className="sr-only">{t("loadingPublicEventInfo")}</span>
            </div>
          </div>
        )}

        {!content && error && (
          <div className="border-t py-16 text-center">
            <p className="text-muted-foreground font-medium">{error}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void load()}
              className="mt-4"
            >
              {t("tryAgain")}
            </Button>
          </div>
        )}

        {content &&
          (embedded ? (
            <HomeOverview {...content} />
          ) : (
            <PublicPageContent
              content={offerApply ? content : { ...content, openApplications: [] }}
              language={language}
              t={t}
              appHref={appHref}
              appLabel={appLabel}
              now={now}
            />
          ))}
      </Landmark>
      {!embedded && <PublicFooter />}
    </div>
  );
}

function PublicPageContent({
  content,
  language,
  t,
  appHref,
  appLabel,
  now,
}: {
  content: Content;
  language: "es" | "gl" | "en";
  t: Translate;
  appHref: string;
  appLabel: string;
  now: number;
}) {
  const {
    event,
    schedule,
    sponsors,
    collaborators,
    challenges,
    screenAnnouncements,
    openApplications,
  } = content;
  const upcomingSchedule = schedule.filter((item) => Date.parse(item.endsAt) >= now).slice(0, 4);
  const eventPhase = useEventPhase(event);
  return (
    <>
      <section className="py-12 sm:py-24">
        <h1 className="text-balance wrap-break-word font-display text-4xl font-normal sm:text-6xl">
          {event.name ?? "hackOS"}
        </h1>
        {event.tagline && (
          <p className="text-muted-foreground text-pretty mt-4 max-w-2xl text-lg">
            {event.tagline}
          </p>
        )}
        <div className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
          {openApplications.length > 0 && (
            <Button size="lg" asChild>
              <Link href={withReturnPath("/signup", "/my-applications")}>
                {t("applyNow")}
                <ArrowRightIcon aria-hidden="true" className="size-4" />
              </Link>
            </Button>
          )}
          {/* The header already carries this link; the hero repeats it only as its sole action. */}
          {openApplications.length === 0 && (
            <Button size="lg" asChild>
              <Link href={appHref}>{appLabel}</Link>
            </Button>
          )}
        </div>
        {eventPhase.kind !== "none" && (
          <div className="border-border bg-card mt-10 inline-flex max-w-full flex-col rounded-surface border p-4 sm:p-5">
            <EventPhaseDisplay
              phase={eventPhase}
              className="mt-1 block font-mono text-3xl font-semibold tabular-nums sm:text-5xl"
            />
          </div>
        )}
      </section>

      <nav aria-label={t("onThisPage")} className="flex flex-wrap gap-2 focus-within:pb-6">
        {[
          ...(openApplications.length
            ? [{ id: "applications-title", label: t("openApplications") }]
            : []),
          ...(screenAnnouncements.length
            ? [{ id: "announcements-title", label: t("publicAnnouncements") }]
            : []),
          { id: "schedule-title", label: t("publicSchedule") },
          { id: "challenges-title", label: t("challengesAndPrizes") },
          { id: "gallery-title", label: t("projectGallery") },
          { id: "sponsors-title", label: t("sponsors") },
          ...(collaborators.length
            ? [{ id: "collaborators-title", label: t("collaborators") }]
            : []),
        ].map(({ id, label }) => (
          <Button
            key={id}
            variant="ghost"
            size="sm"
            className="sr-only h-auto min-h-[var(--control-height-compact)] max-w-full whitespace-normal text-left focus-visible:not-sr-only"
            asChild
          >
            <a href={`#${id}`} onClick={(event) => jumpToSection(event, id)}>
              {label}
            </a>
          </Button>
        ))}
      </nav>

      {openApplications.length > 0 && (
        <section aria-labelledby="applications-title" className="py-12">
          <SectionHeading id="applications-title">{t("openApplications")}</SectionHeading>
          <div className="mt-6 grid gap-3 md:grid-cols-2">
            {openApplications.map((form) => (
              <div
                key={form.id}
                className="hover:border-primary/30 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between rounded-surface border p-5 transition-colors"
              >
                <div className="min-w-0">
                  <h3 className="type-subheading">{form.name}</h3>
                  <p className="text-muted-foreground mt-1 text-sm">
                    {[
                      form.waitlist_enabled ? t("waitlistFull") : null,
                      form.granted_role_name,
                      form.close_at
                        ? `${t("closes")} ${dateTime(form.close_at, event.timezone, language)}`
                        : null,
                    ]
                      .filter((part) => part && part.toLowerCase() !== form.name.toLowerCase())
                      .join(" · ")}
                  </p>
                </div>
                <Button asChild size="sm">
                  {/* Selecting a specific form survives account creation and
                      verification (#188): land directly back on this form. */}
                  <Link href={withReturnPath("/signup", `/my-applications/${form.id}`)}>
                    {form.waitlist_enabled ? t("joinWaitlist") : t("apply")}
                  </Link>
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}

      {screenAnnouncements.length > 0 && (
        <section aria-labelledby="announcements-title" className="py-12">
          <SectionHeading id="announcements-title">{t("publicAnnouncements")}</SectionHeading>
          <div className="mt-6 grid gap-3 md:grid-cols-2">
            {screenAnnouncements.map((item) => (
              <article key={item.id} className="rounded-surface border p-5">
                <h3 className="type-subheading">{item.title}</h3>
                <p className="text-muted-foreground text-pretty mt-2 wrap-anywhere whitespace-pre-wrap text-sm">
                  {item.body}
                </p>
              </article>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="schedule-title" className="py-12">
        <SectionHeading id="schedule-title">{t("publicSchedule")}</SectionHeading>
        {upcomingSchedule.length ? (
          <ol className="mt-6 divide-y">
            {upcomingSchedule.map((item) => (
              <li key={item.id}>
                <Link
                  href={`/timetable?activity=${item.id}`}
                  className="grid gap-1 rounded-sm py-4 hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:grid-cols-[12rem_1fr_auto] sm:gap-4"
                >
                  <time className="text-muted-foreground text-sm tabular-nums">
                    {dateTime(item.startsAt, event.timezone, language)}
                  </time>
                  <div className="min-w-0">
                    <h3 className="type-subheading wrap-anywhere">{item.title}</h3>
                    <ScheduleLinks item={item} className="mt-2" />
                  </div>
                  <p className="text-muted-foreground text-sm">
                    {[activityTypeLabel(item.type, t), item.location].filter(Boolean).join(", ")}
                  </p>
                </Link>
              </li>
            ))}
          </ol>
        ) : (
          <EmptyState
            className="mt-6"
            title={schedule.length ? t("scheduleNoUpcoming") : t("schedulePending")}
          />
        )}
        {schedule.length > 0 && (
          <Button
            asChild
            variant="outline"
            className="mt-4 h-auto min-h-[var(--control-height-default)] max-w-full whitespace-normal"
          >
            <Link href="/timetable">
              {t("viewSchedule")}
              <ArrowRightIcon className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        )}
      </section>

      <section aria-labelledby="challenges-title" className="py-12">
        <SectionHeading id="challenges-title">{t("challengesAndPrizes")}</SectionHeading>
        {challenges.length ? (
          <div className="mt-6 grid auto-rows-fr gap-4 md:grid-cols-2">
            {challenges.map((challenge) => (
              <ChallengeCard key={challenge.id} challenge={challenge} />
            ))}
          </div>
        ) : (
          <EmptyState inline className="mt-6" title={t("challengesPending")} />
        )}
      </section>

      <section aria-labelledby="gallery-title" className="py-12">
        <Link
          href="/gallery"
          className="group inline-flex items-center gap-2 rounded-sm focus-visible:outline-2"
        >
          <SectionHeading id="gallery-title">{t("projectGallery")}</SectionHeading>
          <ArrowRightIcon
            aria-hidden="true"
            className="size-5 transition-transform group-hover:translate-x-1 motion-reduce:transition-none"
          />
        </Link>
      </section>

      <section aria-labelledby="sponsors-title" className="py-12">
        <h2
          id="sponsors-title"
          tabIndex={-1}
          className="landing-section-heading min-w-0 wrap-anywhere text-balance font-display text-2xl font-normal"
        >
          {t("sponsors")}
        </h2>
        {sponsors.length ? (
          <SponsorGrid
            sponsors={sponsors}
            className="mt-6 h-auto min-h-[var(--control-height-default)] max-w-full whitespace-normal"
          />
        ) : (
          <EmptyState inline className="mt-6" title={t("sponsorsPending")} />
        )}
      </section>

      {collaborators.length > 0 && (
        <section aria-labelledby="collaborators-title" className="py-12">
          <h2
            id="collaborators-title"
            tabIndex={-1}
            className="landing-section-heading min-w-0 wrap-anywhere text-balance font-display text-2xl font-normal"
          >
            {t("collaborators")}
          </h2>
          <SponsorGrid
            sponsors={collaborators}
            className="mt-6 h-auto min-h-[var(--control-height-default)] max-w-full whitespace-normal"
          />
        </section>
      )}
    </>
  );
}

// The jump links are visible only while focused, so moving focus to the heading
// collapses them and shifts the layout above the target. Scroll after that
// collapse; the native anchor jump lands before it and leaves the heading under
// the sticky header in Firefox and WebKit.
function jumpToSection(event: React.MouseEvent<HTMLAnchorElement>, id: string) {
  const heading = document.getElementById(id);
  if (!heading || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  window.history.pushState(null, "", `#${id}`);
  heading.focus({ preventScroll: true });
  syncPublicHeaderHeight();
  heading.scrollIntoView({ block: "start" });
}

function SectionHeading({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2
      id={id}
      tabIndex={-1}
      className="landing-section-heading min-w-0 wrap-anywhere text-balance font-display text-2xl font-normal"
    >
      {children}
    </h2>
  );
}

function activityTypeLabel(type: string | null, t: Translate) {
  const kind = toActivityKind(type);
  return kind ? t(activityKindLabelKey(kind)) : type;
}
