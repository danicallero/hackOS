/**
 * Realtime event contract. Everything pushed over SSE — TV
 * screens (H41-H42), operator panels (H31, H34), participant queue status
 * (H38) — is one of these envelopes, serialized as the SSE `data:` payload
 * with the envelope `type` as the SSE event name.
 *
 * Topics are logical subscription channels; a physical SSE connection may
 * carry several independently authorized scopes. Fan-out across API instances rides Valkey pub/sub on
 * `sse:<namespace>:<topic>`.
 */

export const SSE_TOPICS = {
  /** H29-H35, H41 */
  QUEUE: "queue",
  /** synthetic review-fixture queue events; never mirrored to public TV */
  QUEUE_FIXTURE: "queue:fixture",
  /** H36 */
  QUEUE_REVIEW_PREFIX: "queue-review:",
  /** H42 */
  TV: "tv",
  /** H47, H50 */
  CONTENT: "content",
  /** Payload-free mirror of queue and TV changes. */
  PUBLIC_TV: "public-tv",
  /** Payload-free mirror of public-content changes. */
  PUBLIC_CONTENT: "public-content",
  /** H11-H15 */
  APPLICATIONS: "applications",
  /** H16-H21 */
  PROJECTS: "projects",
  /** H7-H10 */
  IDENTITY: "identity",
  /** #934 */
  DIRECTORY: "directory",
  /** H43-H46 */
  SPONSORS: "sponsors",
  /** H22-H28 */
  LOGISTICS: "logistics",
  /** H54 */
  EXPORTS: "exports",
  /** H53 */
  AUDIT: "audit",
  /** Payload-free (H61-H67). */
  HELPDESK: "helpdesk",
  /** #1420 */
  CAMPAIGNS: "campaigns",
  /** Suffixed with the user id: `user:42` (H31, H38). */
  USER_PREFIX: "user:",
} as const;

export interface SseEnvelope<T = unknown> {
  /** Logical scope on multiplexed streams; absent on legacy streams. */
  topic?: string;
  type: string;
  /** Monotonic per-topic sequence for gap detection; no replay or global cursor. */
  id: string;
  at: string;
  data: T;
}

// Canonical event names. Emitters must use these constants.
export const EVENTS = {
  QUEUE_ENTRY_CHANGED: "queue.entry.status_changed",
  QUEUE_ROOM_CHANGED: "queue.room.state_changed",
  QUEUE_REVIEW_CHANGED: "queue.review.changed", // H36
  QUEUE_NOTIFY_ENTER: "queue.entry.notify_enter", // H31
  QUEUE_TEAM_CALLED: "queue.entry.team_called", // Operator-facing echo of a "called" transition (H29, H38).
  TV_MODE_CHANGED: "tv.mode.changed", // H42
  TV_CONFIG_CHANGED: "tv.config.changed", // H42
  CONTENT_SCHEDULE_CHANGED: "content.schedule.changed", // H47
  CONTENT_ANNOUNCEMENT: "content.announcement", // H50
  /** Payload-free invalidation used only on public mirror topics. */
  DATA_CHANGED: "data.changed",
  /** Payload-free refresh signal on a domain-scoped authenticated topic. */
  DOMAIN_CHANGED: "domain.changed",
  /** Client-only signal: a lossy stream requires an authoritative refetch. */
  REALTIME_RESYNC: "realtime.resync",
  LOGISTICS_ACCREDITED: "logistics.accreditation.checked_in", // H22
  LOGISTICS_BADGE_ROTATED: "logistics.badge.rotated", // H23/H28
  LOGISTICS_PRESENCE_SCAN: "logistics.presence.scan", // H24
  LOGISTICS_ACTIVITY_SCAN: "logistics.activity.scan", // H25/H26
  LOGISTICS_MEAL_SCAN_BATCH: "logistics.meal_scan_batch.processed", // H25
  LOGISTICS_WALLET_PASS_UPDATED: "logistics.wallet_pass.updated", // H28
  LOGISTICS_MEAL_PLAN_UPDATED: "logistics.meal_plan.updated", // Payload `{ activityIds }` only (#933).
  LOGISTICS_RSVP_UPDATED: "logistics.rsvp.updated",
  USER_QUEUE_CALLED: "user.queue.called", // H29/H38
  USER_QUEUE_PRECALL: "user.queue.precall", // H38
  USER_QUEUE_CHANGED: "user.queue.changed", // H38
  USER_QUEUE_MESSAGE: "user.queue.message", // H46
  USER_NOTIFICATION: "user.notification",
  /** Payload-free: the account's notification preferences changed elsewhere (web or another device). */
  USER_NOTIFICATION_PREFERENCES_CHANGED: "user.notification_preferences.changed",
  /** Refresh the current account's session facts (roles, capabilities, affiliations). */
  USER_SESSION_CHANGED: "user.session.changed",
  /** H64-H66: a help request the user follows or was routed changed; `{ requestId, status }`. */
  HELPDESK_REQUEST_CHANGED: "helpdesk.request.changed",
  /** `CampaignRenderChange`: ids, status and progress, never text (#1420). */
  CAMPAIGN_RENDER_CHANGED: "campaign.render.changed",
  EXPORT_REQUEST_CHANGED: "exports.request.status_changed", // H54
  /** Payload `{ eventKey, status }` (H53). */
  EDITION_CHANGED: "edition.changed",
} as const;

export type EventName = (typeof EVENTS)[keyof typeof EVENTS];

/** Public scope identifiers accepted by /api/realtime/stream (#892). Never Valkey topics. */
export const REALTIME_SCOPES = {
  PERSONAL: "personal",
  QUEUE: "queue",
  LOGISTICS: "logistics",
  EXPORTS: "exports",
  CAMPAIGNS: "campaigns",
  PUBLIC_TV: "public-tv",
  PUBLIC_CONTENT: "public-content",
  REVIEW_PREFIX: "review:",
  DOMAIN_PREFIX: "domain:",
} as const;
export const REALTIME_LIMITS = {
  MAX_SCOPES: 16,
  MAX_QUERY_LENGTH: 2048,
  MAX_BUFFER_BYTES: 64 * 1024,
  SUBSCRIPTION_DEBOUNCE_MS: 100,
  /** How long an open stream keeps scopes no consumer wants before shrinking its union (#1494). */
  SCOPE_LINGER_MS: 5 * 60_000,
} as const;

export const domainScope = (topic: string): string => `${REALTIME_SCOPES.DOMAIN_PREFIX}${topic}`;
export const reviewScope = (entryId: number | string): string =>
  `${REALTIME_SCOPES.REVIEW_PREFIX}${entryId}`;
