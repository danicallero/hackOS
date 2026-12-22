"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { LoadFailure } from "@/components/common/load-failure";
import { LimitedList, RowList } from "@/components/common/page-section";
import { mayNeedPlace } from "@/components/home/next-steps";
import { PublicFooter } from "@/components/layout/public-footer";
import { PublicTopBar, syncPublicHeaderHeight } from "@/components/layout/public-top-bar";
import { announcementContent } from "@/components/public/announcement-content";
import { AppStoreNotice } from "@/components/public/app-store-notice";
import { prizeNames } from "@/components/public/challenge-view";
import { HomeOverview } from "@/components/public/home-overview";
import { LANDING_WRAP, LandingHero, LandingSkeleton } from "@/components/public/landing-hero";
import { LandingProjects } from "@/components/public/landing-projects";
import { LandingSchedule } from "@/components/public/landing-schedule";
import { LandingRow, LandingSection } from "@/components/public/landing-section";
import {
  displayText,
  type PublicAnnouncement,
  type PublicApplicationForm,
  type PublicChallenge,
  type PublicEvent,
  type PublicSponsor,
} from "@/components/public/public-types";
import { SponsorGrid } from "@/components/public/sponsor-grid";
import { Button } from "@/components/ui/button";
import { useNow } from "@/hooks/use-now";
import { formatEventDate } from "@/lib/datetime";
import { type Translate, useLocale } from "@/lib/i18n";
import type { PublicScheduleItem } from "@/lib/logistics";
import {
  type FeaturedProjects,
  getFeaturedProjects,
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
import { cn, metaLine } from "@/lib/utils";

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
  // Its own request: only an open gallery answers it, and it must not hold back the rest (H18).
  const galleryOpen = !embedded && content !== null && isGalleryPublic(content.event, now);
  const [projects, setProjects] = useState<FeaturedProjects | null>(null);
  const [projectsError, setProjectsError] = useState<unknown>(null);
  const loadProjects = useCallback(async () => {
    try {
      setProjects(await getFeaturedProjects());
      setProjectsError(null);
    } catch (reason) {
      setProjectsError(reason);
    }
  }, []);
  useEffect(() => {
    if (galleryOpen) void loadProjects();
  }, [galleryOpen, loadProjects]);
  const Landmark = embedded ? "div" : "main";
  return (
    <div className={embedded ? "min-w-0" : "relative flex min-h-dvh min-w-0 flex-col"}>
      {!embedded && <PublicTopBar />}
      {!embedded && <AppStoreNotice />}
      {/* The app shell already provides the page's only <main> (#1172). */}
      <Landmark
        id={embedded ? undefined : "main-content"}
        tabIndex={embedded ? undefined : -1}
        className={embedded ? undefined : "flex-1 outline-none"}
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
              projects={projects}
              projectsError={projectsError}
              onRetryProjects={() => void loadProjects()}
              language={language}
              t={t}
              now={now}
            />
          ))}
      </Landmark>
      {!embedded && <PublicFooter />}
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
  projects,
  projectsError,
  onRetryProjects,
  language,
  t,
  now,
}: {
  content: Content;
  projects: FeaturedProjects | null;
  projectsError: unknown;
  onRetryProjects: () => void;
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
  const upcoming = schedule.filter((item) => Date.parse(item.endsAt) >= now).slice(0, 4);
  const onlyForm = openApplications.length === 1 ? openApplications[0] : undefined;
  const gallery = isGalleryPublic(event, now) && { href: "/gallery", label: t("projectGallery") };
  const timetable = schedule.length > 0 && { href: "/timetable", label: t("viewSchedule") };
  const actions = [
    openApplications.length > 0 && {
      href: withReturnPath(
        "/signup",
        onlyForm ? `/my-applications/${onlyForm.id}` : "/my-applications",
      ),
      label: onlyForm?.waitlist_enabled ? t("joinWaitlist") : t("applyNow"),
    },
    gallery,
    timetable,
  ]
    .filter((action) => action !== false)
    .slice(0, 2);
  // A section with nothing published is left out: a visitor cannot act on what is missing (H49).
  const sections = [
    screenAnnouncements.length > 0 && {
      id: "announcements",
      title: t("publicAnnouncements"),
      body: (
        <RowList>
          {screenAnnouncements.map((item) => (
            <article key={item.id} className="py-4">
              <h3 className="text-lg font-medium wrap-anywhere">{item.title}</h3>
              <p className="text-muted-foreground max-w-prose text-base text-pretty wrap-anywhere whitespace-pre-wrap">
                {item.body}
              </p>
            </article>
          ))}
        </RowList>
      ),
    },
    (projectsError !== null || Boolean(projects?.items.length)) && {
      id: "projects",
      title: t("projects"),
      body: projects ? (
        <LandingProjects {...projects} />
      ) : (
        <LoadFailure
          title={t("couldNotLoadProjects")}
          error={projectsError}
          onRetry={onRetryProjects}
        />
      ),
    },
    // While people choose how to take part, the forms matter more than the timetable.
    openApplications.length > 1 && {
      id: "applications",
      title: t("openApplications"),
      body: (
        <RowList>
          {openApplications.map((form) => (
            // #188
            <LandingRow
              key={form.id}
              href={withReturnPath("/signup", `/my-applications/${form.id}`)}
              title={form.name}
              detail={metaLine([
                form.waitlist_enabled ? t("waitlistFull") : null,
                form.close_at
                  ? `${t("closes")} ${formatEventDate(form.close_at, language, "dateTime", event.timezone)}`
                  : null,
              ])}
            />
          ))}
        </RowList>
      ),
    },
    openApplications.length < 2 &&
      upcoming.length > 0 && {
        id: "schedule",
        title: t("publicSchedule"),
        body: <LandingSchedule items={upcoming} timezone={event.timezone} now={now} />,
      },
    challenges.length > 0 && {
      id: "challenges",
      title: t("challengesAndPrizes"),
      body: (
        <LimitedList>
          {challenges.map((challenge) => (
            <LandingRow
              key={challenge.id}
              href={`/challenge/${challenge.id}`}
              title={displayText(challenge.title, language)}
              detail={metaLine([challenge.enterprise.name, ...prizeNames(challenge.prizes)])}
            />
          ))}
        </LimitedList>
      ),
    },
    sponsors.length > 0 && {
      id: "sponsors",
      title: t("sponsors"),
      body: <SponsorGrid sponsors={sponsors} className={LOGOS} />,
    },
    collaborators.length > 0 && {
      id: "collaborators",
      title: t("collaborators"),
      body: <SponsorGrid sponsors={collaborators} className={LOGOS} />,
    },
  ].filter((section) => section !== false);
  return (
    <div className={LANDING_WRAP}>
      <LandingHero
        event={event}
        actions={actions}
        applicationsCloseAt={onlyForm?.close_at ?? null}
      />

      {sections.length > 0 && (
        <nav
          aria-label={t("onThisPage")}
          className="sr-only flex-wrap gap-2 focus-within:not-sr-only focus-within:flex focus-within:py-4"
        >
          {sections.map(({ id, title }) => (
            <Button
              key={id}
              variant="ghost"
              className="max-w-full whitespace-normal text-left"
              asChild
            >
              <a href={`#${id}`} onClick={(event) => jumpToSection(event, id)}>
                {title}
              </a>
            </Button>
          ))}
        </nav>
      )}

      {sections.map(({ id, title, body }) => (
        <LandingSection key={id} id={id} title={title}>
          {body}
        </LandingSection>
      ))}
    </div>
  );
}

const LOGOS = "sm:grid-cols-3 xl:grid-cols-4";

// The jump links collapse when focus moves to the section, shifting the layout. A native anchor
// jump lands before that and leaves the title under the sticky header in Firefox and WebKit.
function jumpToSection(event: React.MouseEvent<HTMLAnchorElement>, id: string) {
  const section = document.getElementById(id);
  if (!section || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  window.history.pushState(null, "", `#${id}`);
  section.focus({ preventScroll: true });
  syncPublicHeaderHeight();
  section.scrollIntoView({ block: "start" });
}
