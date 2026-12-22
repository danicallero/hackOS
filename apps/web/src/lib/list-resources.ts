import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import { api } from "@/lib/api";
import { loadStaffProjectPage } from "@/lib/native-projects";
import { readServerState, type ServerStateKey } from "@/lib/server-state";
import { staffProjectKey, staffProjectQuery } from "@/lib/staff-project-list";
import { loadUserDirectory } from "@/lib/user-directory";

/**
 * Pages and the navigation warm-up read the same entries, so hovering a link fills
 * the cache the destination paints from.
 */
interface ListResource {
  key: ServerStateKey;
  path: string;
  query?: Record<string, string | number | boolean | undefined | null>;
}

export const challengesResource = (admin: boolean): ListResource => ({
  key: ["challenges", admin ? "all" : "mine"],
  path: admin ? "/api/challenges" : "/api/challenges/mine",
});
export const enterprisesResource: ListResource = {
  key: ["enterprises", "list"],
  path: "/api/enterprises",
};
export const applicationsResource: ListResource = {
  key: ["applications", "forms"],
  path: "/api/applications",
};
export const usersDirectoryKey = (q: string): ServerStateKey => ["users", "directory", q];
export const scheduleResource: ListResource = { key: ["schedule", "items"], path: "/api/schedule" };

export function fetchListResource<T>(resource: ListResource, signal?: AbortSignal): Promise<T> {
  return api.get<T>(resource.path, { signal, query: resource.query });
}

function resourcesFor(href: string, can: (capability: Capability) => boolean): ListResource[] {
  switch (href) {
    case "/enterprises":
      return can(CAPABILITIES.SPONSORS_MANAGE) ? [enterprisesResource] : [];
    case "/applications":
      return can(CAPABILITIES.APPLICATIONS_MANAGE) ? [applicationsResource] : [];
    case "/users":
      return [];
    case "/schedule":
      return can(CAPABILITIES.SCHEDULE_READ) || can(CAPABILITIES.SCHEDULE_MANAGE)
        ? [scheduleResource]
        : [];
    default:
      return [];
  }
}

/** A failure is ignored: the page reads again and reports it. */
export function warmRoute(href: string, can: (capability: Capability) => boolean): void {
  if (href === "/users" && can(CAPABILITIES.USERS_READ)) {
    readServerState(usersDirectoryKey(""), (signal) => loadUserDirectory(signal, "")).catch(
      () => undefined,
    );
  }
  if (href === "/projects" && can(CAPABILITIES.PROJECTS_READ)) {
    const first = staffProjectQuery({
      search: "",
      submission: "",
      challengeId: "",
      sort: [],
      offset: 0,
    });
    readServerState(staffProjectKey(first), (signal) => loadStaffProjectPage(first, signal)).catch(
      () => undefined,
    );
  }
  for (const resource of resourcesFor(href, can)) {
    readServerState(resource.key, (signal) => fetchListResource(resource, signal)).catch(
      () => undefined,
    );
  }
}
