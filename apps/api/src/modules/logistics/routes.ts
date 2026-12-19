import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { config } from "../../config.js";
import { pool } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import {
  getRequestAuthorizationContext,
  requireAnyCapability,
  requireAuth,
  requireCapability,
  userHasCapability,
} from "../../lib/capabilities.js";
import { sendCsv } from "../../lib/csv.js";
import { ForbiddenError, UnauthorizedError } from "../../lib/errors.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import { contentDisposition } from "../../lib/http-headers.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { pageSlice } from "../../lib/pagination.js";
import { keyByUser, rateLimitGuard } from "../../lib/rate-limit.js";
import {
  type RouteAccessPolicy,
  routeAccessOption as routeAccess,
} from "../../lib/route-policy.js";
import { sharedCache } from "../../lib/shared-cache.js";
import { subscribe } from "../../lib/sse.js";
import { isTranslationAvailable } from "../notifications/translate/index.js";
import {
  checkIn,
  checkInUser,
  lookupByTicket,
  lookupByUserId,
  removeBadge,
  rotateBadge,
} from "./accreditation.js";
import { logisticsTopicForFixture } from "./active-broadcast.js";
import { activityScan } from "./activities.js";
import { buildGoogleSaveUrl } from "./google-wallet.js";
import { serveLegacyAudiences, toRoleAudiences } from "./legacy-audiences.js";
import { exportMealPlanCsv, mealPlanSummaries } from "./meal-plans.js";
import { enqueueMealScanBatch } from "./offline-meals.js";
import { listPeople, searchPeople } from "./people.js";
import {
  allHours,
  createPresenceSignal,
  deletePresenceActivity,
  deleteTimeLog,
  listTimeLogs,
  occupancyEstimate,
  openSessions,
  presenceConflicts,
  presenceLookup,
  presenceScan,
  presenceTimeline,
  updatePresenceActivity,
  updateTimeLog,
  userHours,
} from "./presence.js";
import { exportHoursCsv } from "./presence-export.js";
import { queryScanLog, staffScanCounts, staffScanRanking } from "./scan-log.js";
import { SCANNER_ROSTER_CAPABILITIES, scannerSnapshot } from "./scanner-sync.js";
import {
  addScheduleOwner,
  callerScheduleAudiences,
  createScheduleItem,
  deleteScheduleItem,
  listAudienceRoles,
  listSchedule,
  listScheduleForAudiences,
  listScheduleOwnerCandidates,
  listScheduleOwners,
  removeScheduleOwner,
  saveScheduleTranslations,
  setScheduleBulkPublishAt,
  setScheduleVisibility,
  translateScheduleContent,
  updateScheduleItem,
} from "./schedule.js";
import {
  activityIdParam,
  activityScanBody,
  appleDeviceParams,
  appleLogBody,
  applePassParams,
  appleRegistrationBody,
  appleRegistrationsQuery,
  checkInBody,
  checkInUserBody,
  hoursExportQuery,
  logisticsPeopleQuery,
  lookupBody,
  lookupUserBody,
  mealPlanActivityParam,
  mealPlanExportQuery,
  mealPlanSummariesQuery,
  mealPlanSummariesResponse,
  mealScanBatchBody,
  personSearchBody,
  presenceActivityPatchBody,
  presenceListQuery,
  presenceLookupBody,
  presenceScanBody,
  presenceSignalBody,
  publicActivitySchema,
  removeBadgeBody,
  rotateBody,
  scanLogQuery,
  scanLogResponse,
  scannableActivitiesQuery,
  scannerRoleStatsResponse,
  scannerSnapshotResponse,
  scheduleBody,
  scheduleBulkPublishAtBody,
  scheduleIdParam,
  scheduleOwnerBody,
  scheduleOwnerCandidatesQuery,
  scheduleOwnerParams,
  schedulePatchBody,
  scheduleTranslateBody,
  scheduleTranslationsBody,
  scheduleVisibilityBody,
  staffScanRankingResponse,
  staffScanStatsResponse,
  ticketResponse,
  timeLogIdParam,
  timeLogPatchBody,
  userHoursExportQuery,
  userIdParam,
  walletAccessQuery,
  walletPurposeParam,
} from "./schemas.js";
import {
  accreditationCountsByRole,
  logisticsStats,
  scannableActivities,
  scannerRoleStats,
} from "./stats.js";
import { ticketQrPayload } from "./tickets.js";
import {
  appleChangedSerials,
  appleLog,
  buildApplePass,
  registerAppleDevice,
  requireAppleWebServiceToken,
  unregisterAppleDevice,
} from "./wallet.js";
import { resolveWalletAccessToken } from "./wallet-access.js";

function actor(userId: number | null): number {
  if (userId == null) throw new UnauthorizedError();
  return userId;
}

/**
 * WS-C — accreditation, presence, meals/activities and logistics stats
 * (H22-H27). All scanner mutations carry `idempotencyGuard` so the
 * offline-first apps can retry safely; the server confirmation is the source
 * of truth (H22). Guards are by capability, never role (H8).
 */
export function registerLogisticsRoutes(app: FastifyInstance): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  // #538: operational rate limits, per authenticated staff user (a shared
  // venue IP or multiple devices per staff member would make IP-keying
  // either too loose or wrongly collective — see docs/rate-limiting.md).
  const scanRateLimit = rateLimitGuard(
    "scan",
    { windowSeconds: config.RATE_LIMIT_SCAN_WINDOW_SECONDS, max: config.RATE_LIMIT_SCAN_MAX },
    keyByUser,
  );
  const mealBatchRateLimit = rateLimitGuard(
    "meal-batch",
    {
      windowSeconds: config.RATE_LIMIT_MEAL_BATCH_WINDOW_SECONDS,
      max: config.RATE_LIMIT_MEAL_BATCH_MAX,
    },
    keyByUser,
  );
  const snapshotRateLimit = rateLimitGuard(
    "snapshot",
    {
      windowSeconds: config.RATE_LIMIT_SNAPSHOT_WINDOW_SECONDS,
      max: config.RATE_LIMIT_SNAPSHOT_MAX,
    },
    keyByUser,
  );

  const accredit = requireCapability(CAPABILITIES.ACCREDIT_SCAN);
  const presence = requireCapability(CAPABILITIES.PRESENCE_SCAN);
  const activity = requireCapability(CAPABILITIES.ACTIVITY_SCAN);
  const stats = requireCapability(CAPABILITIES.LOGISTICS_STATS);
  const scheduleManage = requireCapability(CAPABILITIES.SCHEDULE_MANAGE);
  // schedule:manage implies read (H48, H59).
  const scheduleRead = requireAnyCapability(
    CAPABILITIES.SCHEDULE_READ,
    CAPABILITIES.SCHEDULE_MANAGE,
  );
  // Read guards let a station load its own data without the stats capability:
  // a door operator (PRESENCE_SCAN) sees occupancy/hours; a meal/activity
  // operator (ACTIVITY_SCAN) can list scannable activities with live counts.
  const presenceRead = requireAnyCapability(
    CAPABILITIES.PRESENCE_SCAN,
    CAPABILITIES.LOGISTICS_STATS,
  );
  const scanRead = requireAnyCapability(CAPABILITIES.ACTIVITY_SCAN, CAPABILITIES.LOGISTICS_STATS);
  const ticketRead = requireAnyCapability(CAPABILITIES.USERS_READ, CAPABILITIES.ACCREDIT_SCAN);
  const logisticsRead = requireAnyCapability(...SCANNER_ROSTER_CAPABILITIES);
  const access = {
    authenticated: { kind: "authenticated" } as const,
    publicContent: { kind: "public", anonymousCategory: "public-content" } as const,
    // The device protocol acts on a pass by serial and token; passes of any
    // edition keep refreshing (multi-edition plan: device data is global).
    applePasskit: {
      kind: "token",
      policy: "apple-passkit-web-service",
      edition: "global",
    } as const,
    scopedWallet: { kind: "token", policy: "scoped-wallet-access" } as const,
    accredit: { kind: "capability", capability: CAPABILITIES.ACCREDIT_SCAN } as const,
    presence: { kind: "capability", capability: CAPABILITIES.PRESENCE_SCAN } as const,
    activity: { kind: "capability", capability: CAPABILITIES.ACTIVITY_SCAN } as const,
    stats: { kind: "capability", capability: CAPABILITIES.LOGISTICS_STATS } as const,
    scheduleManage: { kind: "capability", capability: CAPABILITIES.SCHEDULE_MANAGE } as const,
    scheduleRead: {
      kind: "capability",
      anyOf: [CAPABILITIES.SCHEDULE_READ, CAPABILITIES.SCHEDULE_MANAGE],
    } as const,
    presenceRead: {
      kind: "capability",
      anyOf: [CAPABILITIES.PRESENCE_SCAN, CAPABILITIES.LOGISTICS_STATS],
    } as const,
    scanRead: {
      kind: "capability",
      anyOf: [CAPABILITIES.ACTIVITY_SCAN, CAPABILITIES.LOGISTICS_STATS],
    } as const,
    ticketRead: {
      kind: "capability",
      anyOf: [CAPABILITIES.USERS_READ, CAPABILITIES.ACCREDIT_SCAN],
    } as const,
    logisticsRead: { kind: "capability", anyOf: SCANNER_ROSTER_CAPABILITIES } as const,
  } satisfies Record<string, RouteAccessPolicy>;

  // Full replace-all seed for the native SQLite scanners. Revoked badges travel
  // as each person's history; the global revoked lists are always empty (H23).
  typed.get(
    "/api/scanner/snapshot",
    {
      ...routeAccess(access.logisticsRead),
      preHandler: [snapshotRateLimit, logisticsRead],
      schema: {
        summary: "Synchronize native scanner data",
        description:
          "Returns the lightweight people, current/revoked badge, activity, and scan-count snapshot used by offline native scanners. Person cards include an authenticated photo URL whenever the person has an account photo, whether or not their public profile shares it. A successful response replaces the local snapshot; queued mutations remain separate and replay with idempotency keys. Anonymized accounts (H54) are excluded from `people`. Rate limited per staff user (#538, docs/rate-limiting.md).",
        response: { 200: scannerSnapshotResponse },
      },
    },
    async (req) => scannerSnapshot(actor(req.userId)),
  );

  // Lightweight per-role counts for the scanner home screen's stats tiles
  // (Confirmed/Accredited/Inside) — a direct read model so the operator does
  // not pull and recompute from the full roster snapshot on every refresh.
  typed.get(
    "/api/scanner/role-stats",
    {
      ...routeAccess(access.logisticsRead),
      preHandler: logisticsRead,
      schema: {
        summary: "Scanner stats by role",
        description:
          "Per-role counts of accreditation-eligible, already-accredited, and currently-inside people, broken down by role and individual capability-holder status so staff filters do not include non-staff people sharing a role. Eligible means the person currently holds at least one assigned active role with eventAccess enabled. The client sums whatever role groups it has filtered to.",
        response: { 200: scannerRoleStatsResponse },
      },
    },
    async (req) => ({ byRole: await scannerRoleStats(actor(req.userId)) }),
  );

  typed.get(
    "/api/public/activities",
    {
      preSerialization: serveLegacyAudiences,
      ...routeAccess(access.publicContent),
      schema: {
        summary: "Published schedule, audience-aware",
        description:
          "H47/H48/H59 schedule feed, including requiresScan and the linked activityId for scanner navigation. Everyone else (including anonymous callers) sees the items without audience plus those naming a role they hold; holders of the Sponsor role also get the coordinators (owners) and contactNote (never the staff-only notes) on the items tagged with it. Non-staff responses expose only the audience tags that apply to that caller, keeping client-side audience filters within the caller's actual access. Staff (a caller holding `schedule:read` or `schedule:manage`; any other capability, such as an attendee's own `queue:status`, does not count) is unconditionally exempt from both the audience filter *and* the visibility/publishAt one — the full run-of-show including drafts and items scheduled to reveal later, each with its notes, coordinators (owners)/contactNote, and its own `visibility` so a staff client can tell a draft apart from a live item (H59 follow-up: previewing a draft on the run-of-show shouldn't require publishing it first).",
        response: { 200: z.object({ items: z.array(publicActivitySchema) }) },
      },
    },
    async (req) => {
      const caller = await callerScheduleAudiences(getRequestAuthorizationContext(req));
      // Callers with the same audience set get the same feed, so one query serves them all.
      const audienceKey = caller.isStaff ? "staff" : [...caller.audiences].sort().join(",");
      return {
        items: await sharedCache("content", `activities:${audienceKey}`, 15, () =>
          listScheduleForAudiences(caller),
        ),
      };
    },
  );

  // ── unified person lookup (any logistics station) ────────────────────────

  typed.get(
    "/api/accreditation/stats",
    { ...routeAccess(access.accredit), preHandler: accredit },
    async () => ({
      byRole: await accreditationCountsByRole(),
    }),
  );

  typed.post(
    "/api/logistics/people/search",
    {
      ...routeAccess({ ...access.logisticsRead, emailVerification: "none" }),
      preHandler: logisticsRead,
      schema: {
        body: personSearchBody,
        description:
          "Unified person lookup for logistics stations (H22-H27). Every comparison is case-insensitive, and the fuzzy tier is also accent-insensitive ('perez' finds 'Pérez') with run-on/trailing whitespace between name and surname collapsed before matching ('Ana   Perez', 'Perez ' both match). `q` is resolved as: an exact ticket token, then someone's CURRENT badge id (a rotated-away badge never shadows the current holder), then a rotated-away badge (matchedBy `badge_history`), then a name / surname / 'name surname' / 'surname name' / email / DNI substring. Exact identifier hits return exactly one person; the fuzzy fallback returns up to 10. `fields` whitelists which extra user fields come back (email, badgeId, dni, shirtSize, notes, confirmed); defaults to email + badgeId + confirmed. Anonymized accounts (H54) never match, on any tier. Read-only; any logistics capability grants access.",
      },
    },
    async (req) => ({
      results: await searchPeople(req.body.q, req.body.fields, actor(req.userId)),
    }),
  );

  typed.get(
    "/api/logistics/people",
    {
      ...routeAccess(access.logisticsRead),
      preHandler: logisticsRead,
      schema: {
        querystring: logisticsPeopleQuery,
        summary: "People roster for the logistics people finder",
        description:
          "Unlike /api/logistics/people/search (query-required), this lists the active roster — id, name, surname, email, current badge, DNI, effective role name, current role-derived event-access flag, confirmed-spot flag, and ground-truth present flag (last door scan, not an estimate) (H22-H24). Without `limit` it returns every active person, never truncated, as `{ items }`. With `limit` (1-200, plus `offset`) it returns that page as `{ items, total }`, ordered by surname, name, id, where `total` counts the roster matching `q` (case- and accent-insensitive match on name, surname, email, DNI or current badge id). `q` also narrows the unpaged list. Anonymized accounts (H54) are excluded. Read-only; any logistics capability grants access.",
      },
    },
    async (req) =>
      listPeople(actor(req.userId), {
        q: req.query.q,
        page: { limit: req.query.limit, offset: req.query.offset },
      }),
  );

  // ── H22 accreditation ────────────────────────────────────────────────────

  typed.post(
    "/api/accreditation/lookup",
    {
      ...routeAccess({ ...access.accredit, emailVerification: "none" }),
      preHandler: accredit,
      schema: {
        body: lookupBody,
        description:
          "Resolve an entrance-ticket QR token to the full person card staff needs to accredit (H22): identity fields (name, DNI, email, shirt size), intolerances, notes, confirmed-spot history, current badge if already accredited, and hasEventAccess (H43) — whether this ticket's owner currently holds real role-derived event access; false means the historical ticket token still exists (permanent, plan/07 invariant 7) but check-in will be refused. Read-only.",
      },
    },
    async (req) => lookupByTicket(req.body.ticketToken, actor(req.userId)),
  );

  typed.post(
    "/api/accreditation/lookup-user",
    {
      ...routeAccess({ ...access.accredit, emailVerification: "none" }),
      preHandler: accredit,
      schema: {
        body: lookupUserBody,
        description:
          "Same person card as /api/accreditation/lookup but keyed by user id — used after a search hit or a deep link from the user profile (H22). Read-only.",
      },
    },
    async (req) => lookupByUserId(req.body.userId, actor(req.userId)),
  );

  typed.post(
    "/api/accreditation/check-in",
    {
      ...routeAccess(access.accredit),
      preHandler: [scanRateLimit, accredit, idempotencyGuard],
      schema: {
        body: checkInBody,
        description:
          "Assign a badge to the ticket's owner and log the check-in (H22). Idempotency-key replays are safe; 409 if the badge belongs to someone else, the badge id is actually a ticket token, or the person is already accredited (use /api/accreditation/rotate to replace a badge); 403 if the ticket's owner no longer holds event access (H43) — the tickets row is permanent, so a stale/captured QR does not itself expire, but check-in still checks live event access. Rate limited per staff user (#538, docs/rate-limiting.md).",
      },
    },
    async (req) =>
      checkIn(actor(req.userId), {
        ticketToken: req.body.ticketToken,
        badgeId: req.body.badgeId,
        method: req.body.method,
        assignedAt: req.body.assignedAt,
      }),
  );

  typed.post(
    "/api/accreditation/check-in-user",
    {
      ...routeAccess(access.accredit),
      preHandler: [scanRateLimit, accredit, idempotencyGuard],
      schema: {
        body: checkInUserBody,
        description:
          "Same as /api/accreditation/check-in but keyed by user id instead of ticket token (H22). For an unassigned person, attendeeRole atomically creates the participant/mentor relationship and ticket before badge assignment. 403 if the person still has no event access after that (H43). Rate limited per staff user (#538, docs/rate-limiting.md). Offline replays send assignedAt (when the operator assigned the badge; never in the future, never before the previous assignment, at most 72 h old, else 400): it becomes the badge assignment boundary so scans taken with the badge meanwhile are not rejected as predating it (H54).",
      },
    },
    async (req) =>
      checkInUser(actor(req.userId), {
        userId: req.body.userId,
        badgeId: req.body.badgeId,
        method: req.body.method,
        attendeeRole: req.body.attendeeRole,
        assignedAt: req.body.assignedAt,
      }),
  );

  // ── H23 badge rotation ───────────────────────────────────────────────────

  typed.post(
    "/api/accreditation/rotate",
    {
      ...routeAccess(access.accredit),
      preHandler: [scanRateLimit, accredit, idempotencyGuard],
      schema: {
        body: rotateBody,
        description:
          "Replace someone's badge (H23): identify the person by userId (preferred) or by their current badge id. The old badge is revoked everywhere, wallet badge passes are voided, and the change is audited with the given reason. 409 if the new badge is already assigned or is actually a ticket token, or if currentBadgeId is given and is no longer that person's badge. Rate limited per staff user (#538, docs/rate-limiting.md). Accepts the same bounded assignedAt as check-in for offline replays (H54).",
      },
    },
    async (req) =>
      rotateBadge(actor(req.userId), {
        userId: req.body.userId,
        currentBadgeId: req.body.currentBadgeId,
        newBadgeId: req.body.newBadgeId,
        reason: req.body.reason,
        assignedAt: req.body.assignedAt,
      }),
  );

  typed.post(
    "/api/accreditation/remove",
    {
      ...routeAccess(access.accredit),
      preHandler: [scanRateLimit, accredit, idempotencyGuard],
      schema: {
        body: removeBadgeBody,
        description:
          "Remove someone's badge assignment. Rate limited per staff user (#538, docs/rate-limiting.md).",
      },
    },
    async (req) => removeBadge(actor(req.userId), req.body),
  );

  // ── H24 presence ─────────────────────────────────────────────────────────

  typed.post(
    "/api/presence/lookup",
    {
      ...routeAccess({ ...access.presence, emailVerification: "none" }),
      preHandler: presence,
      schema: { body: presenceLookupBody },
    },
    async (req) => presenceLookup(req.body.badgeId, actor(req.userId)),
  );

  typed.post(
    "/api/presence/scan",
    {
      ...routeAccess(access.presence),
      preHandler: [scanRateLimit, presence, idempotencyGuard],
      schema: {
        body: presenceScanBody,
        description:
          "Log a door in/out scan (H24). Rate limited per staff user (#538, docs/rate-limiting.md).",
      },
    },
    async (req) =>
      presenceScan(actor(req.userId), {
        badgeId: req.body.badgeId,
        kind: req.body.kind,
        scannedAt: req.body.scannedAt,
      }),
  );

  typed.get(
    "/api/presence/estimate",
    { ...routeAccess(access.presenceRead), preHandler: presenceRead },
    async (req) => occupancyEstimate({ actorId: actor(req.userId) }),
  );

  typed.get(
    "/api/presence/hours",
    {
      ...routeAccess(access.presenceRead),
      preHandler: presenceRead,
      schema: {
        querystring: presenceListQuery,
        summary: "Presence hours per person",
        description:
          "Hours of presence for every person with presence signals this edition (H24), ordered by user id. Without `limit` the response is the bare array of `{ userId, name, surname, hours }`. With `limit` (1-200, plus `offset`) it is `{ items, total }` for that page, `total` being everyone with signals.",
      },
    },
    async (req) => {
      const all = await allHours({ actorId: actor(req.userId) });
      const page = { limit: req.query.limit, offset: req.query.offset };
      return page.limit === undefined ? all : { items: pageSlice(all, page), total: all.length };
    },
  );

  // Staff reconciliation queue: open sessions, stale ones flagged (H24).
  typed.get(
    "/api/presence/open",
    {
      ...routeAccess(access.presenceRead),
      preHandler: presenceRead,
      schema: {
        querystring: presenceListQuery,
        summary: "Open presence sessions",
        description:
          "People currently inside whose last door scan is an entry, longest-silent first, stale ones flagged (H24). Without `limit` the response is `{ items }` with every open session. With `limit` (1-200, plus `offset`) it is `{ items, total }` for that page, `total` being all open sessions.",
      },
    },
    async (req) => {
      const all = await openSessions({ actorId: actor(req.userId) });
      const page = { limit: req.query.limit, offset: req.query.offset };
      return page.limit === undefined
        ? { items: all }
        : { items: pageSlice(all, page), total: all.length };
    },
  );

  typed.get(
    "/api/presence/conflicts",
    {
      ...routeAccess(access.presenceRead),
      preHandler: presenceRead,
      schema: {
        summary: "Presence records to repair",
        description:
          "Every pair of door entries with no exit or activity between them this edition, newest first, with the person to correct (H24). Returns `{ items }`.",
      },
    },
    async (req) => ({ items: await presenceConflicts({ actorId: actor(req.userId) }) }),
  );

  typed.get(
    "/api/presence/hours/:userId",
    {
      ...routeAccess(access.presenceRead),
      preHandler: presenceRead,
      schema: { params: userIdParam },
    },
    async (req) => userHours(req.params.userId, { actorId: actor(req.userId) }),
  );

  // H24/H54: bulk + single-user hours CSV exports, gated stricter than plain
  // presence:scan since the export carries DNI + email for many people at once.
  typed.get(
    "/api/presence/hours/export.csv",
    {
      ...routeAccess(access.stats),
      preHandler: stats,
      schema: {
        querystring: hoursExportQuery,
        summary: "Export presence hours as CSV",
        description:
          "Bulk hours export for the presence Hours tab (H24/H54). `format=reduced` (default) is one row per participant: user_id, name, surname, email, dni, hours. `format=full` adds one `detail` row per presence window under each participant's `summary` row (row_type column distinguishes them; summary-only and detail-only columns are blank on the other kind), so the breakdown stays inside one valid CSV table. Each detail row reports the activity (if any) that opened/closed the window, time_logged_in/time_logged_out, whether it was confirmed by a real door exit, whether it expired with no confirming signal (expired=true, time_aggregated=0), and time_aggregated (the hours it contributed). `userIds` (comma-separated) scopes the export to an already-filtered client-side list; `minHours` is an additional server-side floor applied on top. Requires logistics:stats.",
      },
    },
    async (req, reply) => {
      const csv = await exportHoursCsv({
        format: req.query.format,
        minHours: req.query.minHours,
        userIds: req.query.userIds,
        actorId: actor(req.userId),
      });
      return sendCsv(reply, "presence-hours.csv", csv);
    },
  );

  typed.get(
    "/api/presence/hours/:userId/export.csv",
    {
      ...routeAccess(access.stats),
      preHandler: stats,
      schema: {
        params: userIdParam,
        querystring: userHoursExportQuery,
        summary: "Export one participant's presence hours as CSV",
        description:
          "Same shape as GET /api/presence/hours/export.csv but scoped to a single participant (H24/H54) — used from that person's profile page. Requires logistics:stats.",
      },
    },
    async (req, reply) => {
      const csv = await exportHoursCsv({
        format: req.query.format,
        userIds: [req.params.userId],
        actorId: actor(req.userId),
      });
      return sendCsv(reply, `presence-hours-${req.params.userId}.csv`, csv);
    },
  );

  // Raw scan admin — view/correct individual door scans (H24 usability).
  typed.get(
    "/api/presence/logs/:userId",
    {
      ...routeAccess(access.presenceRead),
      preHandler: presenceRead,
      schema: { params: userIdParam },
    },
    async (req) => ({ items: await listTimeLogs(req.params.userId, actor(req.userId)) }),
  );

  typed.get(
    "/api/presence/timeline/:userId",
    {
      ...routeAccess(access.presenceRead),
      preHandler: presenceRead,
      schema: {
        params: userIdParam,
        summary: "Presence timeline for one person",
        description:
          "Unified presence view (H24): every door/activity signal in order, the derived " +
          "certainty windows (secured/provisional/invalid, plus a `conflict` flag on windows " +
          "invalidated by an illegal in→in sequence), the effective certainty-window duration, " +
          "and `conflicts[]` — pairs of consecutive door entries with no exit/activity between " +
          "them, with the log ids and time bounds needed to insert the missing signal. " +
          "`activities[]` lists the activities a manual activity signal can point at: the " +
          "scannable set (meals + `requires_scan`), plus any activity this person already " +
          "has a log against so an existing signal stays editable.",
      },
    },
    async (req) => presenceTimeline(req.params.userId, { actorId: actor(req.userId) }),
  );

  typed.post(
    "/api/presence/signals/:userId",
    {
      ...routeAccess(access.presence),
      preHandler: [presence, idempotencyGuard],
      schema: { params: userIdParam, body: presenceSignalBody },
    },
    async (req, reply) =>
      reply
        .code(201)
        .send(await createPresenceSignal(actor(req.userId), req.params.userId, req.body)),
  );

  typed.patch(
    "/api/presence/logs/:id",
    {
      ...routeAccess(access.presence),
      preHandler: [presence, idempotencyGuard],
      schema: { params: timeLogIdParam, body: timeLogPatchBody },
    },
    async (req) =>
      updateTimeLog(actor(req.userId), req.params.id, {
        kind: req.body.kind,
        scannedAt: req.body.scannedAt,
        notes: req.body.notes,
      }),
  );

  typed.patch(
    "/api/presence/activity-logs/:id",
    {
      ...routeAccess(access.presence),
      preHandler: [presence, idempotencyGuard],
      schema: { params: timeLogIdParam, body: presenceActivityPatchBody },
    },
    async (req) => updatePresenceActivity(actor(req.userId), req.params.id, req.body),
  );

  typed.delete(
    "/api/presence/activity-logs/:id",
    {
      ...routeAccess(access.presence),
      preHandler: [presence, idempotencyGuard],
      schema: { params: timeLogIdParam },
    },
    async (req) => deletePresenceActivity(actor(req.userId), req.params.id),
  );

  typed.delete(
    "/api/presence/logs/:id",
    {
      ...routeAccess(access.presence),
      preHandler: [presence, idempotencyGuard],
      schema: { params: timeLogIdParam },
    },
    async (req) => deleteTimeLog(actor(req.userId), req.params.id),
  );

  // ── H25 meals / H26 activities ───────────────────────────────────────────

  // Scannable activities with live counts — powers the meal/activity station
  // pickers and their inline stats (available to scan operators, not just
  // LOGISTICS_STATS).
  typed.get(
    "/api/activities/scannable",
    {
      ...routeAccess(access.scanRead),
      preHandler: scanRead,
      schema: { querystring: scannableActivitiesQuery },
    },
    async (req) => ({ items: await scannableActivities(req.query.category) }),
  );

  typed.post(
    "/api/activities/:id/scan",
    {
      ...routeAccess(access.activity),
      preHandler: [activity, idempotencyGuard],
      schema: {
        params: activityIdParam,
        body: activityScanBody,
        description:
          "Records one meal or activity-attendance event using either a current badge or an entry ticket, including participants without an assigned badge. Every distinct idempotent scan is recorded, including repeats; door presence remains the separate state-transition flow. An offline scan of a badge accredited offline carries expectedUserId: if the badge ended up with another person (409 badge_owner_mismatch) or was never assigned, the scan is rejected instead of crediting its real owner.",
      },
    },
    async (req, reply) => {
      const r = await activityScan(actor(req.userId), req.params.id, {
        badgeId: req.body.badgeId,
        ticketToken: req.body.ticketToken,
        expectedUserId: req.body.expectedUserId,
        allowRepeat: req.body.allowRepeat,
        scannedAt: req.body.scannedAt,
      });
      return reply.code(r.status).send(r.body);
    },
  );

  typed.post(
    "/api/activities/:id/meal-scans/batch",
    {
      ...routeAccess(access.activity),
      preHandler: [mealBatchRateLimit, activity, idempotencyGuard],
      schema: {
        params: activityIdParam,
        body: mealScanBatchBody,
        description:
          "Enqueue an offline device's batch of meal scans (up to 100 per request) for async processing. Rate limited per staff user by request, not scan count, so a large offline-replay burst still fits within a handful of batches (#538, docs/rate-limiting.md).",
      },
    },
    async (req) =>
      enqueueMealScanBatch(actor(req.userId), req.params.id, {
        deviceId: req.body.deviceId,
        scans: req.body.scans,
      }),
  );

  // ── H27 stats ────────────────────────────────────────────────────────────

  typed.get(
    "/api/logistics/stats",
    {
      ...routeAccess(access.stats),
      preHandler: stats,
      schema: {
        summary: "Live event statistics",
        description:
          "H27 aggregate accreditation, estimated current presence, meal servings and activity attendance, plus `hourly` (UTC-hour buckets of accreditations, meal servings and activity scans) for peak-load and attendance-curve charts. Each activity includes presentAttendees: distinct attendees intersected with the current presence estimate, so coverage charts use the same population for numerator and denominator; `attendanceByRole` (expected, accredited and estimated inside per role) and `projects` (submitted projects and how many entered each visible non-mandatory challenge). Requires logistics statistics access; excludes synthetic and inactive accounts.",
      },
    },
    async () => logisticsStats(),
  );

  // ── #933 sponsor meal plans: planned headcounts and catering export ─────

  typed.get(
    "/api/logistics/meal-plans",
    {
      ...routeAccess(access.stats),
      preHandler: stats,
      schema: {
        querystring: mealPlanSummariesQuery,
        summary: "Planned sponsor meal headcounts",
        description:
          "Per meal offered to sponsors (meal-kind activity whose attendance is asked of sponsors, ended meals included): how many sponsor representatives plan to attend, declined, or have not answered, plus the intolerance breakdown and the number with dietary notes among those attending. Aggregates only; excludes inactive and anonymized accounts, and counts only test accounts for a synthetic review operator (real ones otherwise). Hidden schedule entries are not offered. `activityId` narrows to one meal. Requires logistics statistics access.",
        response: { 200: mealPlanSummariesResponse },
      },
    },
    async (req) => ({ meals: await mealPlanSummaries(actor(req.userId), req.query.activityId) }),
  );

  typed.get(
    "/api/logistics/meal-plans/:activityId/export.csv",
    {
      ...routeAccess({ kind: "capability", capability: CAPABILITIES.MEAL_PLANS_EXPORT }),
      preHandler: requireCapability(CAPABILITIES.MEAL_PLANS_EXPORT),
      schema: {
        params: mealPlanActivityParam,
        querystring: mealPlanExportQuery,
        summary: "Export a meal's attendees for catering",
        description:
          "One row per sponsor representative planning to attend the meal: name, surname, enterprise, intolerances (labels in `language`, default es) and dietary notes. Carries per-person dietary data, so it requires the meal-plans:export capability and every download writes an `export` audit row. A synthetic review operator only sees test accounts. 404 when the activity is not a meal offered to sponsors.",
      },
    },
    async (req, reply) => {
      const actorId = actor(req.userId);
      const csv = await exportMealPlanCsv(actorId, req.params.activityId, req.query.language);
      await audit(pool, {
        actorId,
        entityType: "meal_plan_export",
        entityId: req.params.activityId,
        action: "export",
      });
      return sendCsv(reply, `meal-plan-${req.params.activityId}.csv`, csv);
    },
  );

  typed.get(
    "/api/logistics/stream",
    { ...routeAccess(access.logisticsRead), preHandler: logisticsRead },
    async (req, reply) => {
      const synthetic = await isSyntheticOperator(pool, actor(req.userId));
      await subscribe(logisticsTopicForFixture(synthetic), req, reply);
    },
  );

  // ── staff scan history/stats (extends H22-H27) ──────────────────────────

  typed.get(
    "/api/me/logistics/stats",
    {
      ...routeAccess(access.logisticsRead),
      preHandler: logisticsRead,
      schema: {
        summary: "My scan counts",
        description:
          "Counts of scans the calling operator personally performed, by domain: accreditation check-ins, presence door-scans, activity/meal scans. Also returns the total scans, distinct people reached, the first and latest scan times, and facts about the operator's own scanning: `hourly` (UTC hour buckets as ISO instants, ascending, only hours with scans), `busiestHour` (the fullest bucket, earliest on a tie; null without scans), `nightScans` (scans between 00:00 and 05:59 in the event's time zone), and `rank`/`staffCount` (the caller's competition rank by total among all staff with at least one counted scan, and how many such staff there are; rank is null when the caller has no counted scans, and fixture accounts are never ranked). No other staff member's identity or counts are returned. Any scan-capable operator can read their own counts.",
        response: { 200: staffScanStatsResponse },
      },
    },
    async (req) => staffScanCounts(actor(req.userId)),
  );

  typed.get(
    "/api/logistics/stats/by-staff",
    {
      ...routeAccess(access.stats),
      preHandler: stats,
      schema: {
        summary: "Scan ranking across all staff",
        description:
          "Every staff member who performed at least one scan, with their accreditation/presence/activity counts and a total, busiest first. Admin-facing (LOGISTICS_STATS) — this is the cross-staff view, unlike /api/me/logistics/stats.",
        response: { 200: staffScanRankingResponse },
      },
    },
    async () => ({ items: await staffScanRanking() }),
  );

  typed.get(
    "/api/logistics/scan-log",
    {
      ...routeAccess(access.logisticsRead),
      preHandler: logisticsRead,
      schema: {
        summary: "Team-wide scan-log feed",
        description:
          "Paginated history of scans, most recent first, unioning accreditation check-ins, presence door-scans, and activity/meal scans. Defaults to the caller's own scans; a scan-capable operator without LOGISTICS_STATS may only request their own staffId.",
        querystring: scanLogQuery,
        response: { 200: scanLogResponse },
      },
    },
    async (req) => {
      const callerId = actor(req.userId);
      const staffId = req.query.staffId ?? callerId;
      if (
        staffId !== callerId &&
        !(await userHasCapability(
          getRequestAuthorizationContext(req),
          CAPABILITIES.LOGISTICS_STATS,
        ))
      ) {
        throw new ForbiddenError("Cannot view another staff member's scan log");
      }
      return queryScanLog(staffId, req.query.limit, req.query.offset, callerId);
    },
  );

  // ── Schedule CRUD ───────────────────────────────────────────────────────

  typed.get(
    "/api/schedule",
    {
      preSerialization: serveLegacyAudiences,
      ...routeAccess(access.scheduleRead),
      preHandler: scheduleRead,
      schema: {
        summary: "List the full schedule",
        description:
          "Every schedule item, drafts included, with owners, for the staff run-of-show " +
          "(H48, H59). Open to `schedule:read` (view only) and `schedule:manage` holders. " +
          "`liveActivityAudience` says whether the item's audience gets an " +
          "attendee Live Activity (#966). Each item carries its `speakers` (ordered) and linked `enterprises`, " +
          "and the `activityId` to scan against (H25), null when it has no activity.",
      },
    },
    async () => listSchedule(),
  );

  typed.get(
    "/api/schedule/audience-roles",
    {
      ...routeAccess(access.scheduleRead),
      preHandler: scheduleRead,
      schema: {
        summary: "List the roles a schedule item can be addressed to",
        description:
          "The roles marked as publicly visible, for the audience picker (H59). An item " +
          "names them as `role:<id>` in `audiences`; whoever holds at least one sees it " +
          "and, when attendance is asked, is asked.",
        response: { 200: z.array(z.object({ id: z.number().int(), name: z.string() })) },
      },
    },
    async () => listAudienceRoles(),
  );

  typed.post(
    "/api/schedule",
    {
      preSerialization: serveLegacyAudiences,
      ...routeAccess(access.scheduleManage),
      preHandler: scheduleManage,
      schema: {
        body: scheduleBody,
        summary: "Create a schedule item",
        description:
          "Creates a schedule item and its linked scanner activity (H48, H25, H26). " +
          "`audiences` (publicly visible roles, empty = everyone) decides who sees it once shown (H59); `liveActivityAudience` " +
          "(default false) also gives that audience an attendee Live Activity (#966). " +
          "`rsvp` marks the activity as asking attendance to those kinds from creation. " +
          "`speakerUserIds` (ordered) and `enterpriseIds` link speakers and companies; " +
          "an unknown id answers 400 and nothing is saved.",
      },
    },
    async (req, reply) =>
      reply.code(201).send(
        await createScheduleItem(actor(req.userId), {
          title: req.body.title,
          description: req.body.description ?? null,
          location: req.body.location ?? null,
          type: req.body.type ?? null,
          requiresScan: req.body.requiresScan,
          startsAt: req.body.startsAt,
          endsAt: req.body.endsAt,
          visibility: req.body.visibility,
          publishAt: req.body.publishAt ?? null,
          audiences: await toRoleAudiences(req.body.audiences),
          contactNote: req.body.contactNote ?? null,
          notes: req.body.notes ?? null,
          liveActivityAudience: req.body.liveActivityAudience,
          titleLanguage: req.body.titleLanguage,
          rsvp: req.body.rsvp,
          speakerUserIds: req.body.speakerUserIds,
          enterpriseIds: req.body.enterpriseIds,
          guestSpeakers: req.body.guestSpeakers,
          sponsorSlot: req.body.sponsorSlot,
          sponsorReference: req.body.sponsorReference,
        }),
      ),
  );

  typed.patch(
    "/api/schedule/:id",
    {
      preSerialization: serveLegacyAudiences,
      ...routeAccess(access.scheduleManage),
      preHandler: scheduleManage,
      schema: {
        params: scheduleIdParam,
        body: schedulePatchBody,
        summary: "Edit a schedule item",
        description:
          "Partial edit: only the fields sent change (H48, H59). `liveActivityAudience` " +
          "turns the attendee Live Activity for the item's audience on or off (#966). " +
          "`speakerUserIds` and `enterpriseIds` replace the whole list when sent; an unknown id " +
          "answers 400 and nothing changes. Audited.",
      },
    },
    async (req) =>
      updateScheduleItem(actor(req.userId), req.params.id, {
        title: req.body.title,
        description: req.body.description,
        location: req.body.location,
        type: req.body.type,
        requiresScan: req.body.requiresScan,
        startsAt: req.body.startsAt,
        endsAt: req.body.endsAt,
        visibility: req.body.visibility,
        publishAt: req.body.publishAt,
        audiences: await toRoleAudiences(req.body.audiences),
        contactNote: req.body.contactNote,
        notes: req.body.notes,
        liveActivityAudience: req.body.liveActivityAudience,
        titleLanguage: req.body.titleLanguage,
        speakerUserIds: req.body.speakerUserIds,
        enterpriseIds: req.body.enterpriseIds,
        guestSpeakers: req.body.guestSpeakers,
        sponsorSlot: req.body.sponsorSlot,
        sponsorReference: req.body.sponsorReference,
      }),
  );

  typed.get(
    "/api/schedule/translate-availability",
    {
      ...routeAccess(access.scheduleManage),
      preHandler: scheduleManage,
      schema: {
        summary: "Whether automatic translation is configured",
        description:
          "Lets the schedule editor hide/disable the auto-translate action when no provider is configured, instead of offering an action that will fail (H50 extension — modules/notifications/translate/).",
      },
    },
    async () => ({ available: isTranslationAvailable() }),
  );

  typed.post(
    "/api/schedule/translate",
    {
      ...routeAccess({ ...access.scheduleManage, emailVerification: "none" }),
      preHandler: scheduleManage,
      schema: {
        body: scheduleTranslateBody,
        summary: "Auto-translate schedule content",
        description:
          "Machine-translates a title+description into each of targetLanguages via the configured provider, auto-detecting the source language — content-scoped (no id) so both the create and edit forms can call it before the item is saved. Doesn't persist; the caller saves the result via PUT /api/schedule/:id/translations. Only request targets that are actually still blank — this never overwrites a locale that already has translated text (H50 extension).",
      },
    },
    async (req) =>
      translateScheduleContent(
        { title: req.body.title, description: req.body.description },
        req.body.targetLanguages,
      ),
  );

  typed.put(
    "/api/schedule/:id/translations",
    {
      preSerialization: serveLegacyAudiences,
      ...routeAccess(access.scheduleManage),
      preHandler: scheduleManage,
      schema: {
        params: scheduleIdParam,
        body: scheduleTranslationsBody,
        summary: "Manually edit a schedule item's translations",
        description:
          "Saves hand-edited title/description text for one or more locales, merged in independently — editing English doesn't touch a machine-translated Galician entry (H50 extension).",
      },
    },
    async (req) =>
      saveScheduleTranslations(actor(req.userId), req.params.id, req.body.translations),
  );

  typed.delete(
    "/api/schedule/:id",
    {
      ...routeAccess(access.scheduleManage),
      preHandler: scheduleManage,
      schema: { params: scheduleIdParam },
    },
    async (req) => deleteScheduleItem(actor(req.userId), req.params.id),
  );

  typed.post(
    "/api/schedule/visibility",
    {
      ...routeAccess(access.scheduleManage),
      preHandler: scheduleManage,
      schema: { body: scheduleVisibilityBody },
    },
    async (req) => setScheduleVisibility(actor(req.userId), req.body.ids, req.body.visibility),
  );

  typed.post(
    "/api/schedule/publish-at",
    {
      ...routeAccess(access.scheduleManage),
      preHandler: scheduleManage,
      schema: {
        body: scheduleBulkPublishAtBody,
        summary: "Bulk-schedule a reveal time for several hidden items",
        description:
          "Sets publishAt on every listed item at once (H59) — the table's 'schedule for' bulk action. publishAt: null clears scheduling back to manual-only.",
      },
    },
    async (req) => setScheduleBulkPublishAt(actor(req.userId), req.body.ids, req.body.publishAt),
  );

  // ── H59: who's responsible for a schedule item ──────────────────────

  typed.get(
    "/api/schedule/owner-candidates",
    {
      ...routeAccess(access.scheduleManage),
      preHandler: scheduleManage,
      schema: {
        querystring: scheduleOwnerCandidatesQuery,
        summary: "Search schedule owner candidates",
        description:
          "Case- and accent-insensitive account name and email search for a SCHEDULE_MANAGE holder assigning a schedule item's responsible person(s) (H59) — deliberately not gated by the broader USERS_READ.",
      },
    },
    async (req) => ({
      users: await listScheduleOwnerCandidates(req.query.q, req.query.limit),
    }),
  );

  typed.get(
    "/api/schedule/:id/owners",
    {
      ...routeAccess(access.scheduleRead),
      preHandler: scheduleRead,
      schema: {
        params: scheduleIdParam,
        summary: "List a schedule item's responsible person(s)",
        description:
          "H59: who's responsible for a schedule item. Each row is either a real hackOS account (userId, name/surname/email) or a free-text name with no login (freeTextName) — never both.",
      },
    },
    async (req) => ({ owners: await listScheduleOwners(req.params.id) }),
  );

  typed.post(
    "/api/schedule/:id/owners",
    {
      ...routeAccess(access.scheduleManage),
      preHandler: scheduleManage,
      schema: {
        params: scheduleIdParam,
        body: scheduleOwnerBody,
        summary: "Assign a responsible person to a schedule item",
        description:
          "H59: assigns either a real hackOS account (userId) or a free-text name with no login (freeTextName) as responsible for a schedule item — exactly one of the two. 409 if that account is already an owner; free-text names allow duplicates (no account identity to dedupe on).",
      },
    },
    async (req, reply) => {
      const input =
        req.body.userId !== undefined
          ? { userId: req.body.userId }
          : { freeTextName: req.body.freeTextName as string };
      // `return` matters: an async handler that resolves to undefined makes
      // Fastify try to reply a second time (ERR_HTTP_HEADERS_SENT), and the
      // caller gets an empty 201 body instead of the new owner (H59).
      return reply.code(201).send(await addScheduleOwner(actor(req.userId), req.params.id, input));
    },
  );

  typed.delete(
    "/api/schedule/:id/owners/:ownerId",
    {
      ...routeAccess(access.scheduleManage),
      preHandler: scheduleManage,
      schema: {
        params: scheduleOwnerParams,
        summary: "Remove a responsible person from a schedule item",
        description:
          "H59: unassigns one owner row by its own id (not by userId — a free-text owner has none).",
      },
    },
    async (req, reply) => {
      await removeScheduleOwner(actor(req.userId), req.params.id, req.params.ownerId);
      return reply.code(204).send();
    },
  );

  typed.get(
    "/api/me/ticket",
    {
      ...routeAccess(access.authenticated),
      preHandler: requireAuth,
      schema: {
        summary: "View my ticket and badge",
        description:
          "Returns the current user's ticket/badge QR values and accepted spots. It also returns the active Apple Wallet serial number for each purpose so the mobile app can open this account's pass when another account's pass uses the same pass type identifier (H28).",
        response: { 200: ticketResponse },
      },
    },
    async (req) => {
      const userId = actor(req.userId);
      return ticketQrPayload(userId, userId);
    },
  );

  typed.get(
    "/api/users/:userId/ticket",
    {
      ...routeAccess(access.ticketRead),
      preHandler: ticketRead,
      schema: {
        params: userIdParam,
        response: { 200: ticketResponse },
      },
    },
    async (req) => ticketQrPayload(req.params.userId, actor(req.userId)),
  );

  // ── H28 Apple Wallet / PassKit ──────────────────────────────────────────

  typed.get(
    "/api/me/wallet/apple/:purpose.pkpass",
    {
      ...routeAccess(access.authenticated),
      preHandler: requireAuth,
      schema: {
        summary: "Download my Apple Wallet pass",
        description:
          "Authenticated self-service H28 pass issuance. The pass belongs only to the current session's user and is then refreshed by the separate ApplePass web-service token protocol.",
        params: walletPurposeParam,
      },
    },
    async (req, reply) => {
      const { pkpass, passTypeIdentifier, serialNumber } = await buildApplePass(
        actor(req.userId),
        req.params.purpose,
      );
      return reply
        .type("application/vnd.apple.pkpass")
        .header("content-disposition", contentDisposition(`${req.params.purpose}.pkpass`))
        .header("x-apple-pass-type-identifier", passTypeIdentifier)
        .header("x-apple-pass-serial-number", serialNumber)
        .send(pkpass);
    },
  );

  typed.get(
    "/api/wallet/apple/v1/passes/:passTypeIdentifier/:serialNumber",
    {
      ...routeAccess(access.applePasskit),
      preHandler: requireAppleWebServiceToken,
      schema: {
        summary: "PassKit pass refresh",
        description:
          "Apple Wallet web-service endpoint. It requires the pass's `Authorization: ApplePass <authenticationToken>` credential; a session cookie is neither accepted nor needed.",
        params: applePassParams,
      },
    },
    async (req, reply) => {
      const { pkpass, modifiedAt } = await buildApplePass(null, null, {
        passTypeIdentifier: req.params.passTypeIdentifier,
        serialNumber: req.params.serialNumber,
        authorization: req.headers.authorization,
      });
      // PassKit's update protocol: echo back Last-Modified and answer 304
      // when the pass hasn't changed since the device's copy (HTTP dates
      // have second precision, hence the flooring).
      const ifModifiedSince = Date.parse(String(req.headers["if-modified-since"] ?? ""));
      if (
        Number.isFinite(ifModifiedSince) &&
        Math.floor(modifiedAt.getTime() / 1000) <= Math.floor(ifModifiedSince / 1000)
      ) {
        return reply.code(304).send();
      }
      return reply
        .type("application/vnd.apple.pkpass")
        .header("last-modified", modifiedAt.toUTCString())
        .send(pkpass);
    },
  );

  typed.post(
    "/api/wallet/apple/v1/devices/:deviceLibraryIdentifier/registrations/:passTypeIdentifier/:serialNumber",
    {
      ...routeAccess(access.applePasskit),
      preHandler: requireAppleWebServiceToken,
      schema: { params: appleDeviceParams, body: appleRegistrationBody },
    },
    async (req, reply) => {
      const registered = await registerAppleDevice({
        ...req.params,
        authorization: req.headers.authorization,
        pushToken: req.body.pushToken,
      });
      return reply.code(registered ? 201 : 200).send({});
    },
  );

  typed.delete(
    "/api/wallet/apple/v1/devices/:deviceLibraryIdentifier/registrations/:passTypeIdentifier/:serialNumber",
    {
      ...routeAccess(access.applePasskit),
      preHandler: requireAppleWebServiceToken,
      schema: { params: appleDeviceParams },
    },
    async (req, reply) => {
      await unregisterAppleDevice({ ...req.params, authorization: req.headers.authorization });
      return reply.code(200).send({});
    },
  );

  typed.get(
    "/api/wallet/apple/v1/devices/:deviceLibraryIdentifier/registrations/:passTypeIdentifier",
    {
      ...routeAccess(access.applePasskit),
      schema: {
        params: appleDeviceParams.omit({ serialNumber: true }),
        querystring: appleRegistrationsQuery,
      },
    },
    async (req, reply) => {
      const r = await appleChangedSerials({
        ...req.params,
        passesUpdatedSince: req.query.passesUpdatedSince,
      });
      if (r.serialNumbers.length === 0) return reply.code(204).send();
      return r;
    },
  );

  typed.post(
    "/api/wallet/apple/v1/log",
    {
      // H28: Wallet sends its diagnostics without an Authorization header, so a
      // token check here rejected every report and hid the device errors.
      ...routeAccess(access.applePasskit),
      schema: {
        summary: "PassKit device diagnostics",
        description:
          "Apple Wallet device diagnostics. PassKit sends them without credentials, so no token is required; the API only prints the bounded diagnostic lines. A valid `ApplePass` token, when present, also refreshes the logistics wallet view.",
        body: appleLogBody,
      },
    },
    async (req) => appleLog(req.body.logs, req.headers.authorization),
  );

  // ── H28 Google Wallet ────────────────────────────────────────────────────

  typed.get(
    "/api/me/wallet/google/:purpose",
    {
      ...routeAccess(access.authenticated),
      preHandler: requireAuth,
      schema: {
        summary: "Create my Google Wallet save URL",
        description:
          "Authenticated self-service H28 endpoint returning a signed Google Wallet save URL for the caller's own ticket or badge.",
        params: walletPurposeParam,
      },
    },
    async (req) => ({ saveUrl: await buildGoogleSaveUrl(actor(req.userId), req.params.purpose) }),
  );

  // ── scoped, session-less wallet access (issue #369) ──────────────────────
  // Someone who just confirmed their spot from the acceptance email holds a
  // scoped token, not a session. These two routes are the entire surface that
  // token can reach: the pass it was minted for, for the user it names.
  // `req.userId` is deliberately ignored — a signed-in visitor gets the
  // token's pass, never their own.

  typed.get(
    "/api/wallet/scoped/apple/:purpose.pkpass",
    {
      ...routeAccess(access.scopedWallet),
      schema: {
        params: walletPurposeParam,
        querystring: walletAccessQuery,
        summary: "Apple Wallet pass via a scoped token",
        description:
          "Downloads the .pkpass for the user named by a scoped wallet token (issue #369) — the credential returned after confirmation when the resulting roles grant event access (H28). No session is required, created or read: the token alone decides whose pass this is, must match `purpose`, and expires after an hour. 401 if it is unknown, expired, or minted for a different purpose; live ticket entitlement is checked again when the pass is built.",
      },
    },
    async (req, reply) => {
      const { userId } = await resolveWalletAccessToken(req.query.token, req.params.purpose);
      const { pkpass, passTypeIdentifier, serialNumber } = await buildApplePass(
        userId,
        req.params.purpose,
      );
      return reply
        .type("application/vnd.apple.pkpass")
        .header("content-disposition", contentDisposition(`${req.params.purpose}.pkpass`))
        .header("x-apple-pass-type-identifier", passTypeIdentifier)
        .header("x-apple-pass-serial-number", serialNumber)
        .send(pkpass);
    },
  );

  typed.get(
    "/api/wallet/scoped/google/:purpose",
    {
      ...routeAccess(access.scopedWallet),
      schema: {
        params: walletPurposeParam,
        querystring: walletAccessQuery,
        summary: "Google Wallet save URL via a scoped token",
        description:
          "Returns the 'Save to Google Wallet' URL for the user named by a scoped wallet token (issue #369), the session-less counterpart of /api/me/wallet/google/:purpose (H28). Same scoping rules as the Apple route: token decides the user, must match `purpose`, expires after an hour, 401 otherwise.",
      },
    },
    async (req) => {
      const { userId } = await resolveWalletAccessToken(req.query.token, req.params.purpose);
      return { saveUrl: await buildGoogleSaveUrl(userId, req.params.purpose) };
    },
  );
}
