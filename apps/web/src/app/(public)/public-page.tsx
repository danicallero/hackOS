"use client";

import { ArrowRightIcon } from "@phosphor-icons/react/dist/csr/ArrowRight";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FooterMascot } from "@/components/auth/footer-mascot";
import { LoadFailure } from "@/components/common/load-failure";
import { mayNeedPlace } from "@/components/home/next-steps";
import { PublicFooter } from "@/components/layout/public-footer";
import { PublicTopBar, syncPublicHeaderHeight } from "@/components/layout/public-top-bar";
import { announcementContent } from "@/components/public/announcement-content";
import { AppStoreNotice } from "@/components/public/app-store-notice";
import { ChallengeCard } from "@/components/public/challenge-card";
import { HomeOverview } from "@/components/public/home-overview";
import { LANDING_WRAP, LandingHero, LandingSkeleton } from "@/components/public/landing-hero";
import { LandingSchedule } from "@/components/public/landing-schedule";
import type {
  PublicAnnouncement,
  PublicApplicationForm,
  PublicChallenge,
  PublicEvent,
  PublicSponsor,
} from "@/components/public/public-types";
import { SponsorGrid } from "@/components/public/sponsor-grid";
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
import { cn } from "@/lib/utils";

type Content = {
  event: PublicEvent;
  schedule: PublicScheduleItem[];
  sponsors: PublicSponsor[];
  collaborators: PublicSponsor[];
  challenges: PublicChallenge[];
  screenAnnouncements: PublicAnnouncement[];
  openApplications: PublicApplicationForm[];
};

export function PublicPage({ embedded = false }: { embedded?: boolean }) {
  const { language, t } = useLocale();
  const { status, me } = useSessionContext();
  // Someone who already attends is not invited to apply (H12, H55).
  const offerApply = status !== "authenticated" || mayNeedPlace(me);
  const [loaded, setLoaded] = useState<Content | null>(null);
  const [error, setError] = useState<unknown>(null);
  const now = useNow(60_000);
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
      setLoaded({
        event,
        schedule: schedule.items,
        sponsors: sponsorResult.items.filter((item) => item.kind !== "collaborator"),
        collaborators: sponsorResult.items.filter((item) => item.kind === "collaborator"),
        challenges: challengeResult.items,
        // H50/H41-H42: only announcements placed on a screen are public; the rest of the feed is
        // notification delivery.
        screenAnnouncements: announcementResult.items.filter(
          (item) => item.screenPlacement !== "none",
        ),
        openApplications: applicationResult.applications,
      });
      setError(null);
    } catch (reason) {
      setError(reason);
    }
  }, [embedded]);
  useEffect(() => {
    void load();
  }, [load]);
  const content = useMemo(
    () =>
      loaded && {
        ...loaded,
        // H50: resolved here so the landing and Home both read plain text.
        screenAnnouncements: loaded.screenAnnouncements.map((item) => ({
          ...item,
          ...announcementContent(item, language),
        })),
      },
    [loaded, language],
  );
  useEffect(() => {
    if (!embedded && content?.event.name) document.title = content.event.name;
  }, [content, embedded]);
  const Landmark = embedded ? "div" : "main";
  return (
    <div className={embedded ? "min-w-0" : "relative flex min-h-dvh min-w-0 flex-col"}>
      {!embedded && <PublicTopBar />}
      {!embedded && <AppStoreNotice />}
      {/* The app shell already provides the page's only <main> (#1172). */}
      <Landmark
        id={embedded ? undefined : "main-content"}
        tabIndex={embedded ? undefined : -1}
        className={embedded ? undefined : "flex flex-1 flex-col outline-none"}
      >
        {!content && error === null && <LandingSkeleton />}

        {!content && error !== null && (
          <LoadFailure
            title={t("publicEventUnavailable")}
            error={error}
            onRetry={() => void load()}
            className={embedded ? "py-16" : cn(LANDING_WRAP, "py-16")}
          />
        )}

        {content &&
          (embedded ? (
            <HomeOverview {...content} />
          ) : (
            <PublicPageContent
              content={offerApply ? content : { ...content, openApplications: [] }}
              language={language}
              t={t}
              now={now}
            />
          ))}
      </Landmark>
      {!embedded && <PublicFooter mascot={<FooterMascot />} />}
    </div>
  );
}

/** The gallery also enforces this; the link only avoids sending visitors to a refusal (H18). */
function isGalleryPublic(event: PublicEvent, now: number) {
  return (
    event.projectGalleryAudience === "public" &&
    Boolean(event.projectGalleryOpensAt) &&
    Date.parse(event.projectGalleryOpensAt as string) <= now
  );
}

function PublicPageContent({
  content,
  language,
  t,
  now,
}: {
  content: Content;
  language: Language;
  t: Translate;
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
  const upcomingSchedule = schedule.filter((item) => Date.parse(item.endsAt) >= now).slice(0, 5);
  const onlyForm = openApplications.length === 1 ? openApplications[0] : undefined;
  const actions = [
    openApplications.length > 0 && {
      href: withReturnPath(
        "/signup",
        onlyForm ? `/my-applications/${onlyForm.id}` : "/my-applications",
      ),
      label: onlyForm?.waitlist_enabled ? t("joinWaitlist") : t("applyNow"),
    },
    isGalleryPublic(event, now) && { href: "/gallery", label: t("projectGallery") },
    schedule.length > 0 && { href: "/timetable", label: t("viewSchedule") },
  ]
    .filter((action) => action !== false)
    .slice(0, 2);
  // A section with nothing published is left out: a visitor cannot act on what is missing (H49).
  const sections = [
    openApplications.length > 1 && {
      id: "applications-title",
      title: t("openApplications"),
      band: null,
      body: (
        <div className={cardGrid(openApplications.length)}>
          {openApplications.map((form) => (
            // #188
            <Link
              key={form.id}
              href={withReturnPath("/signup", `/my-applications/${form.id}`)}
              className="bg-card hover:border-primary/30 hover:bg-muted/50 focus-visible:outline-ring flex min-w-0 items-center justify-between gap-4 rounded-surface border p-5 transition-colors focus-visible:outline-2"
            >
              <div className="min-w-0">
                <h3 className="type-section-title wrap-anywhere">{form.name}</h3>
                <p className="text-muted-foreground mt-1 text-sm">
                  {[
                    form.waitlist_enabled ? t("waitlistFull") : null,
                    form.granted_role_name,
                    form.close_at
                      ? `${t("closes")} ${formatEventDate(form.close_at, language, "dateTime", event.timezone)}`
                      : null,
                  ]
                    .filter((part) => part && part.toLowerCase() !== form.name.toLowerCase())
                    .join(", ")}
                </p>
              </div>
              <ArrowRightIcon
                aria-hidden="true"
                className="text-muted-foreground size-5 shrink-0"
              />
            </Link>
          ))}
        </div>
      ),
    },
    screenAnnouncements.length > 0 && {
      id: "announcements-title",
      title: t("publicAnnouncements"),
      band: null,
      body: (
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          {screenAnnouncements.map((item) => (
            <article key={item.id} className="bg-card rounded-surface border p-5">
              <h3 className="type-section-title">{item.title}</h3>
              <p className="text-muted-foreground text-pretty mt-1 wrap-anywhere whitespace-pre-wrap text-sm">
                {item.body}
              </p>
            </article>
          ))}
        </div>
      ),
    },
    upcomingSchedule.length > 0 && {
      id: "schedule-title",
      title: t("publicSchedule"),
      band: "deep" as const,
      body: <LandingSchedule items={upcomingSchedule} timezone={event.timezone} now={now} />,
    },
    challenges.length > 0 && {
      id: "challenges-title",
      title: t("challengesAndPrizes"),
      band: null,
      body: (
        <div className={cardGrid(challenges.length)}>
          {challenges.map((challenge) => (
            <ChallengeCard key={challenge.id} challenge={challenge} />
          ))}
        </div>
      ),
    },
    sponsors.length > 0 && {
      id: "sponsors-title",
      title: t("sponsors"),
      band: "plain" as const,
      body: <SponsorGrid boxed sponsors={sponsors} className="mt-6" />,
    },
    collaborators.length > 0 && {
      id: "collaborators-title",
      title: t("collaborators"),
      band: "plain" as const,
      body: <SponsorGrid boxed sponsors={collaborators} className="mt-6" />,
    },
  ].filter((section) => section !== false);
  return (
    <>
      <LandingHero
        event={event}
        actions={actions}
        applicationsCloseAt={onlyForm?.close_at ?? null}
      />

      {sections.length > 0 && (
        <nav
          aria-label={t("onThisPage")}
          className={cn(LANDING_WRAP, "flex flex-wrap gap-2 focus-within:py-4")}
        >
          {sections.map(({ id, title }) => (
            <Button
              key={id}
              variant="ghost"
              className="sr-only max-w-full whitespace-normal text-left focus-visible:not-sr-only"
              asChild
            >
              <a href={`#${id}`} onClick={(event) => jumpToSection(event, id)}>
                {title}
              </a>
            </Button>
          ))}
        </nav>
      )}

      {sections.map(({ id, title, band, body }, index) => (
        <section key={id} aria-labelledby={id} className={band ? BAND[band] : undefined}>
          <div
            className={cn(
              LANDING_WRAP,
              "py-12 sm:py-16",
              // Neighbours on one colour read as one block.
              band && sections[index - 1]?.band === band && "pt-0 sm:pt-0",
              // Room for the mascot standing on the footer, clear of the last row.
              index === sections.length - 1 && "md:pb-48",
            )}
          >
            <h2
              id={id}
              tabIndex={-1}
              className="landing-section-heading min-w-0 wrap-anywhere text-balance font-display text-3xl font-normal sm:text-4xl"
            >
              {title}
            </h2>
            {body}
          </div>
        </section>
      ))}
    </>
  );
}

const BAND = {
  plain: "bg-band text-band-foreground",
  // `dark` switches every token inside, so shared components stay readable on it.
  deep: "dark bg-band-deep text-foreground",
};

/** Three across, except where that would leave one card alone on its row. */
function cardGrid(count: number) {
  return cn(
    "mt-6 grid grid-cols-1 auto-rows-fr gap-4 md:grid-cols-2",
    count > 2 && count !== 4 && "lg:grid-cols-3",
  );
}

// The jump links collapse when focus moves to the heading, shifting the layout. A native anchor
// jump lands before that and leaves the heading under the sticky header in Firefox and WebKit.
function jumpToSection(event: React.MouseEvent<HTMLAnchorElement>, id: string) {
  const heading = document.getElementById(id);
  if (!heading || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  window.history.pushState(null, "", `#${id}`);
  heading.focus({ preventScroll: true });
  syncPublicHeaderHeight();
  heading.scrollIntoView({ block: "start" });
}
