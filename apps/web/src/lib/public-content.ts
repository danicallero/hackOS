import type { PublicEvent } from "@/lib/types";
import { api } from "./api";
import { logisticsApi } from "./logistics";
import { readServerState } from "./server-state";

/**
 * Event and challenge feeds are read by many unrelated components (landing,
 * schedule, people, challenge pages, stats). Routing them through the shared
 * server-state cache gives them one in-flight request and a 30 s reuse window
 * instead of a request per mount (#1227).
 */
export const PUBLIC_EVENT_KEY = ["public", "event"] as const;
export const PUBLIC_CHALLENGES_KEY = ["public", "challenges"] as const;
export const PUBLIC_APPLICATIONS_KEY = ["public", "applications"] as const;

/**
 * One cache key per endpoint: the same URL under two keys is two requests on
 * one page, so every reader of these feeds shares the key and fetcher below.
 */
export const fetchPublicEvent = (signal?: AbortSignal) =>
  api.get<PublicEvent>("/api/public/event", { signal });

export const fetchPublicChallenges = <T>(signal?: AbortSignal) =>
  api.get<{ items: T[] }>("/api/public/challenges", { signal });

/** H11: a form whose window has ended, listed without its template. */
export interface ClosedApplication {
  id: number;
  name: string;
  granted_role_name: string | null;
  close_at: string;
}

// H10: the open list depends on the viewer (invites and late submission
// permits), so it carries the session unlike other public reads.
export const fetchPublicApplications = <T>(signal?: AbortSignal) =>
  api.get<{ applications: T[]; closed?: ClosedApplication[] }>("/api/public/applications", {
    signal,
    credentials: "include",
  });

export const getPublicEvent = () => readServerState(PUBLIC_EVENT_KEY, fetchPublicEvent);

export const getPublicChallenges = <T>() =>
  readServerState(PUBLIC_CHALLENGES_KEY, fetchPublicChallenges<T>);

export const getPublicApplications = <T>() =>
  readServerState(PUBLIC_APPLICATIONS_KEY, fetchPublicApplications<T>);

export const getPublicSponsors = <T>() =>
  readServerState(["public", "sponsors"], (signal) =>
    api.get<{ items: T[] }>("/api/public/sponsors", { signal }),
  );

/** Announcements shown on venue screens; the TV display and the public page read this one URL. */
export const fetchPublicAnnouncements = <T>(signal?: AbortSignal) =>
  api.get<{ items: T[] }>("/api/announcements/public", { signal });

export const getPublicAnnouncements = <T>() =>
  readServerState(["public", "announcements"], fetchPublicAnnouncements<T>);

export const getPublicSchedule = () =>
  readServerState(["public", "schedule"], () => logisticsApi.publicSchedule());
