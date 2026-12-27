import { SSE_TOPICS } from "@hackos/shared/events";
import { pathOf } from "./request-path.js";

declare module "fastify" {
  interface FastifyRequest {
    /** Set by a handler whose successful mutation changed nothing, so no
     * domain refresh is broadcast (#934). */
    domainUnchanged?: boolean;
  }
}

type DomainRule = readonly [matches: (path: string) => boolean, topic: string | null];

const underPath =
  (...prefixes: string[]) =>
  (path: string) =>
    prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
const matchingPath = (pattern: RegExp) => (path: string) => pattern.test(path);

/**
 * Ordered: the first matching rule wins, and a `null` topic means the
 * mutation wakes no shared read model.
 */
const DOMAIN_RULES: readonly DomainRule[] = [
  // H60 private winner edits never invalidate other sponsors or public readers.
  [matchingPath(/^\/api\/challenges\/[^/]+\/winners(?:\/|$)/), null],
  // Application forms and responses share one read-model domain (H11-H15).
  [
    underPath("/api/applications", "/api/responses", "/api/me/applications", "/api/me/responses"),
    SSE_TOPICS.APPLICATIONS,
  ],
  // project and queue membership edits are project read-model writes
  // even when the URL is nested under a challenge (H16-H21).
  [
    (path) =>
      underPath("/api/projects", "/api/repos", "/api/me/projects")(path) ||
      /^\/api\/challenges\/[^/]+\/repos(?:\/|$)/.test(path),
    SSE_TOPICS.PROJECTS,
  ],
  // Public-profile writes, including staff moderation, only change the
  // public profile cards (#934).
  [
    (path) =>
      underPath("/api/me/public-profile")(path) ||
      /^\/api\/users\/[^/]+\/public-profile(?:\/cv)?$/.test(path),
    SSE_TOPICS.DIRECTORY,
  ],
  // Sponsor-owned enterprises and challenges have their own authenticated
  // workspace topic; public-facing writes are mirrored separately.
  [underPath("/api/enterprises", "/api/challenges", "/api/sponsor-pages"), SSE_TOPICS.SPONSORS],
  // These catalogs are maintained by logistics staff and consumed by the
  // application/profile/scanner read models (H7, H12, H22-H27).
  [
    underPath("/api/universities", "/api/public/universities/propose", "/api/food-intolerances"),
    SSE_TOPICS.LOGISTICS,
  ],
  // H61-H67: help desk writes, including the helper profile under /api/me
  // (matched before the identity fallback), refresh helper, inbox and
  // coverage views. Per-request changes also go to each party's user topic.
  [underPath("/api/helpdesk", "/api/me/helper-profile"), SSE_TOPICS.HELPDESK],
  // The event diary is private to its owner and wakes no shared read model;
  // without this, `/api/me` below would refresh every identity view (#935).
  [underPath("/api/me/diary"), null],
  // Device-token registration changes delivery plumbing only. It does not
  // change any identity read model, so invalidating `identity` here makes a
  // mobile profile refresh register the same token again and forms a request
  // loop (#732). Keep the generic audit broadcast, but never wake clients.
  [underPath("/api/me/push-tokens"), null],
  // Same for the Live Activity device/session registry (#966).
  [underPath("/api/me/live-activities"), null],
  // Identity mutations affect users, invitations, and the capability graph
  // (H7-H10). Application-specific /api/me paths were handled above.
  [
    underPath("/api/me", "/api/users", "/api/permissions", "/api/invites", "/api/profile"),
    SSE_TOPICS.IDENTITY,
  ],
  // Event configuration is public content even though only staff can edit it
  // (H42, H47-H49). Announcements and schedule services own their richer
  // events, so they are intentionally not mapped through this fallback.
  [underPath("/api/event"), SSE_TOPICS.CONTENT],
];

/**
 * Map mutation routes to the narrow read-model topic they can affect.
 * Payload-free refresh signals keep unrelated browser surfaces asleep while
 * the domain services retain ownership of richer operational events (H29-H53).
 */
export function mutationDomainForPath(url: string): string | null {
  const path = pathOf(url);
  return DOMAIN_RULES.find(([matches]) => matches(path))?.[1] ?? null;
}

/**
 * Public projections have a stricter ownership boundary than the authenticated
 * sponsor workspace. Only mutations that can change an anonymous sponsor or
 * challenge projection wake `public-content`; private rosters, invite links,
 * queue groups and judging data stay on authenticated topics (H45, #533).
 */
export function publicContentMutationForPath(url: string): boolean {
  const path = pathOf(url);
  const singleResource = (prefix: string): boolean => new RegExp(`^${prefix}/[^/]+$`).test(path);

  return (
    path === "/api/enterprises" ||
    path === "/api/enterprises/visibility" ||
    singleResource("/api/enterprises") ||
    /^\/api\/enterprises\/[^/]+\/logo$/.test(path) ||
    path === "/api/challenges" ||
    path === "/api/challenges/visibility" ||
    singleResource("/api/challenges") ||
    /^\/api\/challenges\/[^/]+\/(?:publish|unpublish|versions\/[^/]+\/restore)$/.test(path)
  );
}

/**
 * Writes owned by other domains that still change a public profile card: the
 * person's name, surname or photo, account removal, project and work-group
 * membership, and challenge publication or titles. They also wake the
 * payload-free `directory` topic (#934). Event-access and queue-status
 * changes are rarer; open profile views pick those up when refocused.
 */
export function directoryMutationForPath(url: string): boolean {
  const path = pathOf(url);
  return (
    path === "/api/me" ||
    path === "/api/me/photo" ||
    // H54: anonymization removes the card (DELETE removal uses the paths above).
    path === "/api/me/anonymize" ||
    /^\/api\/users\/[^/]+\/anonymize$/.test(path) ||
    // H61: the helper profile edits the shared bio and the card's categories.
    path === "/api/me/helper-profile" ||
    // H18: declining the public profile during onboarding withdraws it.
    path === "/api/me/onboarding/networking" ||
    /^\/api\/users\/[^/]+$/.test(path) ||
    mutationDomainForPath(path) === SSE_TOPICS.PROJECTS ||
    path === "/api/challenges/visibility" ||
    /^\/api\/challenges\/[^/]+(?:\/(?:publish|unpublish|versions\/[^/]+\/restore))?$/.test(path)
  );
}
