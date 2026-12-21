"use client";

import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { TV_CONNECTIONS_MODE } from "@hackos/shared/tv-connections";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { WifiHighIcon } from "@phosphor-icons/react/dist/csr/WifiHigh";
import { useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/common/spinner";
import type {
  PublicAnnouncement,
  PublicEvent,
  PublicSponsor,
} from "@/components/public/public-types";
import { TV_REFRESH_JITTER_MS } from "@/hooks/refresh-jitter";
import { useElementSize } from "@/hooks/use-element-size";
import { useEventSource } from "@/hooks/use-event-source";
import { useJitteredCallback } from "@/hooks/use-jittered-callback";
import { useNow } from "@/hooks/use-now";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type PublicScheduleItem, resolveScheduleText } from "@/lib/logistics";
import { fetchPublicAnnouncements } from "@/lib/public-content";
import { getAllRoomViews, type RoomView } from "@/lib/queue";
import {
  bestSponsorColumns,
  DEFAULT_LIVE_CONFIG,
  DEFAULT_ROTATION_SECONDS,
  getTvState,
  getTvVenueConfig,
  liveConfigFrom,
  type TvState,
  type TvVenueConfig,
} from "@/lib/tv";
import { cn } from "@/lib/utils";
import { announcementContent } from "./announcement-content";
import { ConnectionsView } from "./connections-view";
import { EmbeddedAnnouncement } from "./embedded-announcement";
import { GithubView } from "./github-view";
import { CountdownHeader, LiveScreen, ScheduleBlock } from "./live-screen";
import { PublishedWinners } from "./published-winners";
import { RoomsView } from "./rooms-view";
import { SponsorMark } from "./sponsor-mark";
import { TvBlock } from "./tv-blocks";
import { TvBody, TvEmpty, TvHeader, TvScreen } from "./tv-screen";
import { WifiQr } from "./wifi-qr";

/** Matches the `gap-[1.25em]` on the sponsor wall at the 1x scale it is measured against. */
const SPONSOR_WALL_GAP_PX = 20;

type TvData = {
  state: TvState;
  event: PublicEvent;
  rooms: RoomView[];
  schedule: PublicScheduleItem[];
  sponsors: PublicSponsor[];
  announcements: PublicAnnouncement[];
  venue: TvVenueConfig | null;
};

type ScreenPlacement = NonNullable<PublicAnnouncement["screenPlacement"]>;

/** Same cadence as the tv library's mode-slot rotation, for a consistent feel
 * across the venue whenever more than one notice shares a placement. */
const ANNOUNCEMENT_ROTATION_MS = DEFAULT_ROTATION_SECONDS * 1000;

/** The public feed is already filtered to the announcement's validity window.
 * When exactly one notice occupies this placement, show it; when several do,
 * rotate through them by wall-clock time (not per-mount state) so every venue
 * display lands on the same one at the same moment. */
export function activeAnnouncement(
  announcements: PublicAnnouncement[],
  placement: ScreenPlacement,
): PublicAnnouncement | undefined {
  const candidates = announcements.filter(
    (announcement) => announcement.screenPlacement === placement,
  );
  if (candidates.length <= 1) return candidates[0];
  const index = Math.floor(Date.now() / ANNOUNCEMENT_ROTATION_MS) % candidates.length;
  return candidates[index];
}

function ScheduleView({
  schedule,
  event,
  announcement,
}: {
  schedule: PublicScheduleItem[];
  event: PublicEvent;
  announcement?: PublicAnnouncement;
}) {
  const { t } = useLocale();
  return (
    <TvScreen>
      <TvHeader title={t("schedule")} icon={CalendarDotsIcon} eventName={event.name}>
        <CountdownHeader config={DEFAULT_LIVE_CONFIG} event={event} />
      </TvHeader>
      <TvBody className="gap-[1em] p-0">
        {announcement && <EmbeddedAnnouncement announcement={announcement} compact />}
        <TvBlock tone="cream" className="flex min-h-0 flex-1 flex-col border-0 p-[2em]">
          <ScheduleBlock
            schedule={schedule}
            visible={6}
            timezone={event.timezone}
            grow
            large
            showHeading={false}
          />
        </TvBlock>
      </TvBody>
    </TvScreen>
  );
}

function SponsorsView({
  sponsors,
  event,
  announcement,
}: {
  sponsors: PublicSponsor[];
  event: PublicEvent;
  announcement?: PublicAnnouncement;
}) {
  const { t } = useLocale();
  const { ref, width, height } = useElementSize<HTMLUListElement>();
  const columns = bestSponsorColumns({
    count: sponsors.length,
    width,
    height,
    gap: SPONSOR_WALL_GAP_PX,
    maxColumns: 6,
  });
  return (
    <TvScreen>
      <TvHeader eventName={event.name}>
        <CountdownHeader config={DEFAULT_LIVE_CONFIG} event={event} />
      </TvHeader>
      <TvBody className="gap-[1em]">
        {sponsors.length ? (
          // The whole screen belongs to the logos here: tiles split it evenly
          // and each logo fills its tile, so few sponsors read as large marks
          // instead of small ones stranded in the middle of a 4K wall.
          <ul
            ref={ref}
            className="flex min-h-0 flex-1 flex-wrap content-center justify-center gap-[1.25em]"
          >
            {sponsors.map((sponsor) => (
              <li
                key={sponsor.enterpriseId}
                style={{
                  flexBasis: `calc((100% - ${(columns - 1) * 1.25}em) / ${columns})`,
                  maxWidth: "34em",
                }}
                className="bg-(--brand-cream) border-(--brand-ink) flex aspect-3/2 items-center justify-center overflow-hidden border-[0.14em] p-[2em]"
              >
                <SponsorMark sponsor={sponsor} className="max-h-full max-w-full object-contain" />
              </li>
            ))}
          </ul>
        ) : (
          <TvEmpty text={t("sponsorsEmptyDesc")} />
        )}
        {announcement && <EmbeddedAnnouncement announcement={announcement} compact />}
      </TvBody>
    </TvScreen>
  );
}

/**
 * Full-screen Wi-Fi. Reads the venue's configured credentials first so a
 * manual selection can show this with nobody at the control page. Credentials
 * only ever come from the event's venue configuration.
 *
 * Two ways in, side by side and given equal weight: scan the code, or read
 * the credentials. The password is the largest thing on the screen because
 * typing it from across a room is the job this screen exists for — mono,
 * letter-spaced, on its own plate so it never blends into the prose around it.
 */
function WifiView({
  venue,
  event,
  announcement,
}: {
  venue: TvVenueConfig | null;
  event: PublicEvent;
  announcement?: PublicAnnouncement;
}) {
  const { t } = useLocale();
  const ssid = venue?.wifi?.ssid ?? t("wifiDetailsFallback");
  const password = venue?.wifi?.password;
  return (
    <TvScreen>
      {({ portrait }) => (
        <>
          <TvHeader title={t("modeWifi")} icon={WifiHighIcon} eventName={event.name}>
            <CountdownHeader config={DEFAULT_LIVE_CONFIG} event={event} />
          </TvHeader>
          <TvBody className="items-center justify-center">
            {/* Two equal ways in — scan it, or read it — set side by side and
                centered as one block, rather than a small card adrift in a
                large screen. The QR's white plate is the only "card" here;
                a second frame around everything would just add noise. */}
            <div
              className={cn(
                "mx-auto grid w-full max-w-[78em] items-center gap-[4em]",
                portrait
                  ? "grid-cols-1 justify-items-center text-center"
                  : "grid-cols-[minmax(0,1fr)_auto]",
              )}
            >
              <div className="flex min-w-0 flex-col gap-[1.5em]">
                <p className="font-display text-[6em] leading-[1.05] font-bold wrap-break-word">
                  {ssid}
                </p>
                {password && (
                  <p className="bg-(--brand-yellow) text-(--brand-ink) border-(--brand-ink) inline-block self-start border-[0.14em] px-[0.5em] py-[0.2em] font-mono text-[5em] leading-tight font-bold break-all">
                    {password}
                  </p>
                )}
              </div>
              {/* Only when the credentials came from venue config: a QR built
                  from a half-typed operator payload would fail to connect
                  anyone. */}
              {venue?.wifi && <WifiQr wifi={venue.wifi} size="18em" />}
            </div>
            {announcement && <EmbeddedAnnouncement announcement={announcement} compact />}
          </TvBody>
        </>
      )}
    </TvScreen>
  );
}

function FullscreenAnnouncement({
  announcement,
  event,
}: {
  announcement: PublicAnnouncement;
  event: PublicEvent;
}) {
  const { language } = useLocale();
  const content = announcementContent(announcement, language);
  return (
    <TvScreen>
      <TvHeader eventName={event.name}>
        <CountdownHeader config={DEFAULT_LIVE_CONFIG} event={event} />
      </TvHeader>
      <TvBody className="items-center justify-center">
        <article className="max-w-[55em] text-center">
          <h1 className="font-display text-[4em] leading-tight font-bold text-balance">
            {content.title}
          </h1>
          {content.body && (
            <p className="text-muted-foreground mt-[0.75em] text-[1.9em] whitespace-pre-wrap text-pretty">
              {content.body}
            </p>
          )}
        </article>
      </TvBody>
    </TvScreen>
  );
}

/** `activeAnnouncement` derives its pick purely from `Date.now()`, so nothing
 * re-renders the screen when a rotation boundary passes on its own — this
 * forces one on a fixed cadence well below the rotation interval. */
function useAnnouncementRotationTick(): void {
  useNow(1000);
}

export function TvDisplay() {
  const { t, setLanguage } = useLocale();
  const [data, setData] = useState<TvData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  // Bumped on every public invalidation so views with their own endpoint (the
  // connections graph) can refetch without opening a second event stream.
  const [invalidation, setInvalidation] = useState(0);

  // The initial snapshot is the only time the display needs every resource.
  // Subsequent SSE updates are intentionally scoped below so React keeps the
  // active view and its unchanged props in place instead of repainting it from
  // a freshly replaced page-wide data object.
  const load = useCallback(async () => {
    const currentRequest = ++requestId.current;
    try {
      const [state, event, rooms, schedule, sponsorResult, announcementResult, venue] =
        await Promise.all([
          getTvState(),
          api.get<PublicEvent>("/api/public/event"),
          getAllRoomViews(),
          logisticsApi.publicSchedule(),
          api.get<{ items: PublicSponsor[] }>("/api/public/sponsors?kind=sponsor"),
          fetchPublicAnnouncements<PublicAnnouncement>(),
          getTvVenueConfig(),
        ]);
      // A slower older response must never overwrite the state obtained after
      // an SSE event (for example, a mode change followed by a queue update).
      if (currentRequest !== requestId.current) return;
      // The wall's language is an operator setting (TV control), never a
      // signed-in caller's own account preference — LocaleProvider skips that
      // sync on this route, so this is the only place `language` changes here.
      const language = venue.language ?? "es";
      setLanguage(language);
      setData({
        state,
        event,
        rooms,
        // H50 extension: resolve each item's title/description into the TV's
        // configured language here so ScheduleBlock keeps reading plain
        // item.title/item.description unchanged.
        schedule: schedule.items.map((item) => ({
          ...item,
          ...resolveScheduleText(item, language),
        })),
        sponsors: sponsorResult.items,
        announcements: announcementResult.items,
        venue,
      });
      setError(null);
    } catch {
      if (currentRequest === requestId.current) {
        setError(t("tvReconnecting"));
      }
    }
  }, [t, setLanguage]);
  useEffect(() => {
    void load();
  }, [load]);

  // The public TV stream carries every projection invalidation this screen
  // needs (queue/TV plus public content). Always refetch sanitized projections
  // rather than deriving screen state from an SSE payload: raw queue events
  // stay on the operational-only channel.
  const refreshPublicProjection = useJitteredCallback(() => {
    setInvalidation((count) => count + 1);
    void load();
  }, TV_REFRESH_JITTER_MS);

  useEventSource(REALTIME_SCOPES.PUBLIC_TV, {
    events: [EVENTS.DATA_CHANGED],
    onEvent: refreshPublicProjection,
  });

  return <TvView data={data} error={error} invalidation={invalidation} />;
}

/**
 * Split from the data-loading shell so the rotation hook can run against a
 * resolved state without every loading branch having to satisfy the rules of
 * hooks.
 */
function TvView({
  data,
  error,
  invalidation,
}: {
  data: TvData | null;
  error: string | null;
  invalidation: number;
}) {
  const { t } = useLocale();
  const fallbackState: TvState = {
    mode: "rooms",
    payload: null,
    broadcastAt: null,
    source: "default",
  };
  const { mode, payload } = data?.state ?? fallbackState;
  useAnnouncementRotationTick();

  if (!data && !error)
    return (
      <div className="grid min-h-dvh place-items-center" role="status" aria-busy="true">
        <Spinner className="size-10" />
        <span className="sr-only">{t("loadingTvDisplay")}</span>
      </div>
    );
  if (!data)
    return (
      <div className="text-muted-foreground grid min-h-dvh place-items-center p-8 text-center text-2xl">
        {error}
      </div>
    );

  // This is a content layer, not a competing TV mode: it has priority over
  // the selected base mode and disappears at the
  // announcement's own expiry (or when it is deleted).
  const fullscreenAnnouncement = activeAnnouncement(data.announcements, "fullscreen");
  if (fullscreenAnnouncement) {
    return <FullscreenAnnouncement announcement={fullscreenAnnouncement} event={data.event} />;
  }
  const embeddedAnnouncement = activeAnnouncement(data.announcements, "embedded");

  // Each mode arrives with a short fade so a change of scene reads as a deliberate cut, not a flash.
  const screen = (() => {
    if (mode === "live")
      return (
        <PublishedWinners event={data.event}>
          <LiveScreen
            config={liveConfigFrom(payload)}
            event={data.event}
            schedule={data.schedule}
            sponsors={data.sponsors}
            venue={data.venue}
            announcement={embeddedAnnouncement}
            invalidation={invalidation}
          />
        </PublishedWinners>
      );
    if (mode === "schedule")
      return (
        <ScheduleView
          schedule={data.schedule}
          event={data.event}
          announcement={embeddedAnnouncement}
        />
      );
    if (mode === "sponsors")
      return (
        <SponsorsView
          sponsors={data.sponsors}
          event={data.event}
          announcement={embeddedAnnouncement}
        />
      );
    if (mode === "wifi")
      return <WifiView venue={data.venue} event={data.event} announcement={embeddedAnnouncement} />;
    if (mode === "github")
      return (
        <GithubView
          event={data.event}
          schedule={data.schedule}
          sponsors={data.sponsors}
          venue={data.venue}
          invalidation={invalidation}
        />
      );
    if (mode === TV_CONNECTIONS_MODE)
      return (
        <ConnectionsView
          event={data.event}
          invalidation={invalidation}
          announcement={embeddedAnnouncement}
        />
      );
    if (mode === "rooms")
      return (
        <RoomsView rooms={data.rooms} event={data.event} announcement={embeddedAnnouncement} />
      );
    return null;
  })();
  return (
    <div
      key={mode}
      className="h-dvh w-dvw motion-safe:animate-[tv-view-in_var(--tv-motion-enter)_var(--tv-ease-out)_both]"
    >
      {screen}
    </div>
  );
}
