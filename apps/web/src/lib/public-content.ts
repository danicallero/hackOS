import type { PublicEvent } from "@/lib/types";
import { api } from "./api";
import { logisticsApi } from "./logistics";
import type { NativeProject } from "./native-projects";
import { readServerState } from "./server-state";

// Read by many unrelated components; the shared cache gives one request instead of one per mount (#1227).
export const PUBLIC_EVENT_KEY = ["public", "event"] as const;
export const PUBLIC_CHALLENGES_KEY = ["public", "challenges"] as const;
export const PUBLIC_SPONSORS_KEY = ["public", "sponsors"] as const;
export const PUBLIC_APPLICATIONS_KEY = ["public", "applications"] as const;

// Every reader shares these keys and fetchers: one URL under two keys is two requests.
export const fetchPublicEvent = (signal?: AbortSignal) =>
  api.get<PublicEvent>("/api/public/event", { signal });

export const fetchPublicChallenges = <T>(signal?: AbortSignal) =>
  api.get<{ items: T[] }>("/api/public/challenges", { signal });

export const fetchPublicSponsors = <T>(signal?: AbortSignal) =>
  api.get<{ items: T[] }>("/api/public/sponsors", { signal });

/** H11: listed without its template. */
export interface ClosedApplication {
  id: number;
  name: string;
  granted_role_name: string | null;
  close_at: string;
}

// H10: the list depends on the viewer (invites, late permits), so it sends the session.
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
  readServerState(PUBLIC_SPONSORS_KEY, fetchPublicSponsors<T>);

/** One URL shared by the TV display and the public page. */
export const fetchPublicAnnouncements = <T>(signal?: AbortSignal) =>
  api.get<{ items: T[] }>("/api/announcements/public", { signal });

export const getPublicAnnouncements = <T>() =>
  readServerState(["public", "announcements"], fetchPublicAnnouncements<T>);

export const getPublicSchedule = () =>
  readServerState(["public", "schedule"], () => logisticsApi.publicSchedule());

export interface FeaturedProjects {
  items: NativeProject[];
  /** Projects in the whole gallery, not only the featured ones. */
  total: number;
}

const FEATURED_PROJECTS = 3;

/** H18, H60: published winners first; until there are any, the first projects of the gallery. */
export const getFeaturedProjects = () =>
  readServerState<FeaturedProjects>(["public", "projects", "featured"], async (signal) => {
    const read = (winnersOnly?: true) =>
      api.get<FeaturedProjects>("/api/public/projects", {
        signal,
        query: { pageSize: FEATURED_PROJECTS, winnersOnly },
      });
    const [winners, gallery] = await Promise.all([read(true), read()]);
    return { items: winners.items.length ? winners.items : gallery.items, total: gallery.total };
  });
