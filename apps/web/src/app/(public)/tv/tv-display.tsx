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
import { RoomsView } from "./rooms-view";
import { SponsorMark } from "./sponsor-mark";
import { TvBlock } from "./tv-blocks";
import { TvBody, TvEmpty, TvHeader, TvScreen } from "./tv-screen";
import { ViewTransition } from "./view-transition";
import { WifiQr } from "./wifi-qr";

/** Matches the sponsor wall's `gap-[1.25em]` at 1x scale. */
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

const ANNOUNCEMENT_ROTATION_MS = DEFAULT_ROTATION_SECONDS * 1000;
/** A scheduled screen notice reaches its start time without any realtime event. */
const ANNOUNCEMENT_POLL_MS = 15_000;
const LOAD_RETRY_MS = 10_000;

const getAnnouncements = () =>
  api.get<{ items: PublicAnnouncement[] }>("/api/announcements/public", { credentials: "omit" });

/** Rotates by wall-clock time so every display shows the same notice at once. */
export function activeAnnouncement(
  announcements: PublicAnnouncement[],
  placement: ScreenPlacement,
  now = Date.now(),
): PublicAnnouncement | undefined {
  const candidates = announcements.filter(
    ({ screenPlacement, publishAt, expiresAt }) =>
      screenPlacement === placement &&
      (!publishAt || Date.parse(publishAt) <= now) &&
      (!expiresAt || Date.parse(expiresAt) > now),
  );
  if (candidates.length <= 1) return candidates[0];
  const index = Math.floor(now / ANNOUNCEMENT_ROTATION_MS) % candidates.length;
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
            fill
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

/** Credentials only come from the event's venue configuration. */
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
          <TvBody className="p-0">
            <div className="flex min-h-0 flex-1 items-center overflow-hidden p-[2.5em]">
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
                {/* Only from venue config: a QR built from a half-typed operator payload would
                  fail to connect. */}
                {venue?.wifi && <WifiQr wifi={venue.wifi} size="18em" />}
              </div>
            </div>
            {announcement && (
              <div className="shrink-0">
                <EmbeddedAnnouncement announcement={announcement} compact />
              </div>
            )}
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

/**
 * `activeAnnouncement` reads `Date.now()`, so something must re-render when a rotation boundary
 * passes.
 */
function useAnnouncementRotationTick(): void {
  useNow(1000);
}

export function TvDisplay() {
  const { t, setLanguage } = useLocale();
  const [data, setData] = useState<TvData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const [failures, setFailures] = useState(0);
  // Lets views with their own endpoint refetch without a second event stream.
  const [invalidation, setInvalidation] = useState(0);

  // SSE updates refresh in place so the active view is not repainted from scratch.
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
          getAnnouncements(),
          getTvVenueConfig(),
        ]);
      // A slower, older response must not overwrite newer state.
      if (currentRequest !== requestId.current) return;
      // The wall's language is an operator setting; LocaleProvider skips account sync on this
      // route.
      const language = venue.language ?? "es";
      setLanguage(language);
      setData({
        state,
        event,
        rooms,
        // H50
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
        setFailures((count) => count + 1);
      }
    }
  }, [t, setLanguage]);
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (failures === 0) return;
    const timer = window.setTimeout(() => void load(), LOAD_RETRY_MS);
    return () => window.clearTimeout(timer);
  }, [failures, load]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const newestLoad = requestId.current;
      getAnnouncements().then(
        ({ items }) => {
          if (newestLoad !== requestId.current) return;
          setData((current) => current && { ...current, announcements: items });
        },
        // The next tick asks again, and the wall keeps the notices it has.
        () => undefined,
      );
    }, ANNOUNCEMENT_POLL_MS);
    return () => window.clearInterval(timer);
  }, []);

  // Refetch sanitized projections; raw queue events stay on the operational channel.
  const refreshPublicProjection = useJitteredCallback(() => {
    setInvalidation((count) => count + 1);
    void load();
  }, TV_REFRESH_JITTER_MS);

  useEventSource(REALTIME_SCOPES.PUBLIC_TV, {
    events: [EVENTS.DATA_CHANGED],
    onEvent: refreshPublicProjection,
    onResync: refreshPublicProjection,
  });

  return <TvView data={data} error={error} invalidation={invalidation} />;
}

/** Split from the loading shell so the rotation hook runs only on resolved state. */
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

  // Overrides the selected mode until the announcement expires or is deleted.
  const fullscreenAnnouncement = activeAnnouncement(data.announcements, "fullscreen");
  if (fullscreenAnnouncement) {
    return <FullscreenAnnouncement announcement={fullscreenAnnouncement} event={data.event} />;
  }
  const embeddedAnnouncement = activeAnnouncement(data.announcements, "embedded");

  const screen = (() => {
    if (mode === "live")
      return (
        <LiveScreen
          config={liveConfigFrom(payload)}
          event={data.event}
          schedule={data.schedule}
          sponsors={data.sponsors}
          venue={data.venue}
          announcement={embeddedAnnouncement}
          invalidation={invalidation}
        />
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
          announcement={embeddedAnnouncement}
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
    <ViewTransition viewKey={mode} className="h-dvh w-dvw">
      {screen}
    </ViewTransition>
  );
}
