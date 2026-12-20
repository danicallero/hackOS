import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { pool, type Queryable, withTransaction } from "../../../db/pool.js";
import { audit } from "../../../lib/audit.js";
import {
  assertActiveAuthenticatedUser,
  assertAuthenticatedProfileUser,
  createAuthorizationContext,
  getEffectiveCapabilities,
  getRequestAuthorizationContext,
  requireAnyCapability,
  requireAuth,
  requireCapability,
  userHasCapability,
} from "../../../lib/capabilities.js";
import { readScopedEdition } from "../../../lib/edition.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../lib/errors.js";
import { assertFixtureSubjectScope } from "../../../lib/fixture-subject-scope.js";
import { idempotencyGuard, replayCompletedIdempotency } from "../../../lib/idempotency.js";
import { likeTokens, matchesAllTokens } from "../../../lib/like.js";
import { photoUrl } from "../../../lib/profile-files.js";
import { routeAccessConfig as routeAccess } from "../../../lib/route-policy.js";
import { grantedRoleNameSql } from "../../applications/granted-role.js";
import { computeAvailableActions } from "../../applications/response-details.js";
import { getEventTimezone } from "../../event/service.js";
import { languageSchema } from "../../logistics/schemas.js";
import { reconcileTicketAccess } from "../../logistics/tickets.js";
import { enqueueWalletSync } from "../../logistics/wallet-sync.js";
import { readOnboarding } from "../../onboarding/service.js";
import { canCreateMyProject, hasMyProject, myProjects } from "../../projects/service.js";
import { hasMyQueueItems } from "../../queue/reads.js";
import { attendanceKind, hasAcceptedApplication } from "../attendance.js";
import { getBetterAuthSessionToken } from "../auth.js";
import {
  cancelPendingAccountRemoval,
  getAccountRemovalEligibility,
  getPendingAccountRemovalStatus,
  type PendingAccountRemovalStatus,
  runAccountRemoval,
} from "../removal.js";
import { issueRemovalPin } from "../removal-pin.js";
import {
  type AssignedRoleSummary,
  assignAttendeeRole,
  computeMembershipFlags,
  getAssignedRoles,
  getHighestVisibleRoleName,
  hasEventAccess,
} from "../role.js";
import {
  assertNotProtectedRole,
  lockRoleGraph,
  requireRoleAssignmentAuthorityMany,
  SUPERADMIN_ROLE_NAME,
} from "../role-authority.js";

/**
 * Profile routes (H7).
 * - GET /api/me           — own data + derived illustrative role
 * - PATCH /api/me         — own data, RESTRICTED fields only (contact info,
 *   language, food intolerances, shirt size). Email, verification flags,
 *   badge, dni and notes are staff-only or system-only.
 * - GET /api/users/:id    — staff, USERS_READ
 * - PATCH /api/users/:id  — staff, USERS_WRITE; wider field set; audited.
 */

const DIETARY_DATA_STATES = ["not_provided", "present"] as const;

/** H8: a user's complete assigned-role set, for a secondary "all roles" list next to the single displayed role. */
const assignedRoleSchema = z.object({
  id: z.number(),
  name: z.string(),
  position: z.number(),
  isVisible: z.boolean(),
  eventAccess: z.boolean(),
});

/** Fields a user may edit on themself (H7: "consultar mis datos… y si detecto un error"). */
const selfPatchSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    surname: z.string().min(1).max(200).optional(),
    language: languageSchema.optional(),
    // Logistics data a participant owns and manages on their own settings page.
    foodIntolerances: z.array(z.number().int()).optional(),
    foodIntoleranceNotes: z.string().max(2000).nullable().optional(),
    shirtSize: z.string().max(10).nullable().optional(),
  })
  .strict();

/** Staff (USERS_WRITE) can additionally fix identity-critical fields. */
const staffPatchSchema = selfPatchSchema
  .extend({
    dni: z.string().max(50).nullable().optional(),
    notes: z.string().max(4000).nullable().optional(),
  })
  .strict();

const attendeeRoleBody = z.object({ role: z.enum(["participant", "mentor"]) }).strict();

const COLUMN_BY_FIELD: Record<string, string> = {
  name: "name",
  surname: "surname",
  language: "language",
  foodIntolerances: "food_intolerances",
  foodIntoleranceNotes: "food_intolerance_notes",
  shirtSize: "shirt_size",
  dni: "dni",
  notes: "notes",
};

const removalEligibilityResponseSchema = z.object({
  action: z.enum(["delete", "anonymize"]),
  reasonCode: z.enum([
    "fresh_account",
    "operational_history",
    "inconsistent_operational_reference",
  ]),
  accessRevoked: z.literal(true),
  operationalHistoryRetained: z.boolean(),
  activeEventConsequences: z.boolean(),
  requiresVenueExit: z.boolean(),
  integrityWarning: z.boolean(),
  securityPinRequired: z.boolean(),
  reauthenticationRequired: z.boolean(),
});

const removalCompletedResponseSchema = z.union([
  z.object({ status: z.literal("completed"), deleted: z.literal(true) }),
  z.object({ status: z.literal("completed"), anonymized: z.literal(true) }),
]);
const removalPendingResponseSchema = z.union([
  z.object({
    status: z.literal("pending_exit"),
    pendingExit: z.literal(true),
    accessRevoked: z.literal(true),
  }),
  z.object({ status: z.literal("processing"), accessRevoked: z.literal(true) }),
]);
const accountRemovalProfileStateSchema = z.union([
  z.object({
    status: z.literal("pending_exit"),
    action: z.literal("anonymize"),
    expiresAt: z.string(),
    canCancel: z.literal(true),
  }),
  z.object({
    status: z.literal("processing"),
    action: z.enum(["delete", "anonymize"]),
    expiresAt: z.string().nullable(),
    canCancel: z.literal(false),
  }),
]);
const accountRemovalStatusResponseSchema = z.union([
  z.object({ status: z.literal("active") }),
  accountRemovalProfileStateSchema,
]);
const removalPinResponseSchema = z.union([
  z.object({ status: z.literal("sent"), expiresAt: z.string() }),
  z.object({ status: z.literal("static") }),
  z.object({ status: z.literal("not_required") }),
]);
const optionalRemovalPinBodySchema = z
  .object({
    securityPin: z
      .string()
      .regex(/^\d{6}$/)
      .optional(),
    reauthenticationPassword: z.string().min(1).max(128).optional(),
  })
  .strict()
  .nullable()
  .optional();

const userResponseSchema = z.object({
  id: z.number(),
  email: z.string(),
  emailVerified: z.boolean(),
  name: z.string().nullable(),
  surname: z.string().nullable(),
  // #934: the authenticated photo route, never a storage or public bucket URL.
  image: z.string().nullable(),
  dni: z.string().nullable(),
  badgeId: z.string().nullable(),
  language: z.string(),
  foodIntolerances: z.array(z.number()),
  foodIntoleranceNotes: z.string().nullable(),
  dietaryDataState: z.enum(DIETARY_DATA_STATES),
  // #933: last explicit dietary answer, including "no restrictions".
  dietaryConfirmedAt: z.string().nullable(),
  shirtSize: z.string().nullable(),
  notes: z.string().nullable(),
  accountState: z.enum(["active", "removal_pending"]),
  isTestAccount: z.boolean(),
  removal: accountRemovalProfileStateSchema.nullable(),
  createdAt: z.string(),
});

const PENDING_PROFILE_TASKS = ["dietary", "meal_plan"] as const;

const userProjectSchema = z.object({
  id: z.number(),
  name: z.string(),
  description: z.string().nullable(),
  github_url: z.string().nullable(),
  demo_url: z.string().nullable(),
  prizes: z.array(z.string()),
  challenges: z.array(
    z.object({
      id: z.number(),
      title: z.string(),
    }),
  ),
});

interface UserRow {
  id: number;
  email: string;
  email_verified: boolean;
  name: string | null;
  surname: string | null;
  photo_key: string | null;
  dni: string | null;
  badge_id: string | null;
  language: string;
  food_intolerances: number[];
  food_intolerance_notes: string | null;
  dietary_data_state: (typeof DIETARY_DATA_STATES)[number];
  dietary_confirmed_at: Date | null;
  notification_onboarded_at: Date | null;
  shirt_size: string | null;
  notes: string | null;
  account_state: "active" | "removal_pending";
  is_test_account: boolean;
  removal_action: "delete" | "anonymize" | null;
  removal_requires_exit: boolean;
  removal_expires_at: Date | null;
  created_at: Date;
}

function serializeUser(row: UserRow, removalStatus?: PendingAccountRemovalStatus) {
  const removal =
    removalStatus && removalStatus.status !== "active"
      ? removalStatus
      : row.account_state === "removal_pending"
        ? row.removal_action === "anonymize" && row.removal_requires_exit
          ? {
              status: "pending_exit" as const,
              action: "anonymize" as const,
              expiresAt: row.removal_expires_at?.toISOString() ?? new Date(0).toISOString(),
              canCancel: true as const,
            }
          : {
              status: "processing" as const,
              action: row.removal_action ?? "anonymize",
              expiresAt: row.removal_expires_at?.toISOString() ?? null,
              canCancel: false as const,
            }
        : null;
  return {
    id: row.id,
    email: row.email,
    emailVerified: row.email_verified,
    name: row.name,
    surname: row.surname,
    image: photoUrl(row.id, row.photo_key),
    dni: row.dni,
    badgeId: row.badge_id,
    language: row.language,
    foodIntolerances: row.food_intolerances,
    foodIntoleranceNotes: row.food_intolerance_notes,
    dietaryDataState: row.dietary_data_state,
    dietaryConfirmedAt: row.dietary_confirmed_at?.toISOString() ?? null,
    shirtSize: row.shirt_size,
    notes: row.notes,
    accountState: row.account_state,
    isTestAccount: row.is_test_account,
    removal,
    createdAt: row.created_at.toISOString(),
  };
}

async function fetchUser(db: Queryable, userId: number, allowPending = false): Promise<UserRow> {
  const { rows } = await db.query(
    `SELECT * FROM users
      WHERE id = $1
        AND ${allowPending ? "account_state IN ('active', 'removal_pending')" : "account_state = 'active'"}
        AND anonymized_at IS NULL`,
    [userId],
  );
  if (!rows[0]) throw new NotFoundError("User not found", { userId });
  return rows[0] as UserRow;
}

/** Ordinary staff surfaces must not discover synthetic reviewer subjects. */
async function assertProfileSubjectScope(actorId: number, subjectId: number): Promise<void> {
  await assertFixtureSubjectScope(pool, actorId, subjectId);
}

/** Read the Better Auth session credential without logging or persisting it. */
async function sessionTokenFromRequest(req: FastifyRequest): Promise<string | null> {
  if (req.sessionToken) return req.sessionToken;
  const authorization = req.headers.authorization;
  if (authorization?.startsWith("Bearer ")) return authorization.slice("Bearer ".length);
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    headers.set(key, Array.isArray(value) ? value.join(", ") : String(value));
  }
  return getBetterAuthSessionToken(headers);
}

function changesDietary(patch: Record<string, unknown>, current: UserRow): boolean {
  const intolerances = patch.foodIntolerances as number[] | undefined;
  if (intolerances !== undefined) {
    const sorted = (list: number[]) => JSON.stringify([...list].sort((a, b) => a - b));
    if (sorted(intolerances) !== sorted(current.food_intolerances ?? [])) return true;
  }
  return (
    patch.foodIntoleranceNotes !== undefined &&
    patch.foodIntoleranceNotes !== current.food_intolerance_notes
  );
}

/**
 * H7/M1.5: name, shirt size and dietary info are committed to badges, orders
 * and headcounts once an application is accepted. Only a changed value is
 * refused: the settings form submits every field.
 */
async function assertProfileEditAllowed(
  db: Queryable,
  current: UserRow,
  patch: Record<string, unknown>,
): Promise<void> {
  const changed = (field: string, stored: unknown) =>
    patch[field] !== undefined && patch[field] !== stored;
  // Dietary data may be written once after acceptance, while no answer
  // exists; any recorded answer (even an empty one) locks it for good.
  const dietaryLocked =
    current.dietary_confirmed_at != null || current.dietary_data_state === "present";
  if (
    changed("name", current.name) ||
    changed("surname", current.surname) ||
    changed("shirtSize", current.shirt_size) ||
    (dietaryLocked && changesDietary(patch, current))
  ) {
    if (await hasAcceptedApplication(db, current.id)) {
      throw new ConflictError(
        "Your profile is locked because an application has been accepted — ask staff to change your name, shirt size, or dietary info.",
        { code: "profile_locked" },
      );
    }
  }
}

async function readHasStatisticsPanels(client: Queryable, userId: number): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT EXISTS (
     SELECT 1
     FROM (
       SELECT DISTINCT ON (scope_key, panel_key) state
       FROM (
         SELECT sa.scope_key, sa.panel_key, sa.state, r.position
           FROM statistics_scope_panel_role_access sa
           JOIN user_roles ur ON ur.role_id = sa.role_id AND ur.user_id = $1
             AND (ur.event_key IS NULL OR ur.event_key = current_edition())
           JOIN roles r ON r.id = ur.role_id AND r.deleted_at IS NULL
          WHERE sa.state <> 'inherit'
       ) decisions
       ORDER BY scope_key, panel_key, position DESC,
         CASE state WHEN 'deny' THEN 2 WHEN 'allow' THEN 1 ELSE 0 END DESC
     ) AS effective
     WHERE effective.state = 'allow'
   ) AS "exists"`,
    [userId],
  );
  return Boolean(rows[0]?.exists);
}

function pendingTasksFor({
  eventAccess,
  dietaryLocked,
  isSponsorRep,
  onboarding,
}: {
  eventAccess: boolean;
  dietaryLocked: boolean;
  isSponsorRep: boolean;
  onboarding: Awaited<ReturnType<typeof readOnboarding>>;
}): (typeof PENDING_PROFILE_TASKS)[number][] {
  const tasks: (typeof PENDING_PROFILE_TASKS)[number][] = [];
  if (!eventAccess) return tasks;
  if (
    !dietaryLocked &&
    onboarding.steps.some((step) => step.step === "dietary" && step.status === "pending")
  ) {
    tasks.push("dietary");
  }
  if (isSponsorRep && onboarding.pendingMealRsvps) tasks.push("meal_plan");
  return tasks;
}

/** Applies a validated patch inside a transaction, auditing when actor != target. */
async function applyUserPatch(
  targetId: number,
  actorId: number,
  patch: Record<string, unknown>,
  source: string,
  { enforceProfileLock = false }: { enforceProfileLock?: boolean } = {},
): Promise<UserRow> {
  const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
  if (entries.length === 0) throw new BadRequestError("Empty patch — nothing to update");

  return withTransaction(async (client) => {
    const { rows: beforeRows } = await client.query(
      `SELECT * FROM users
        WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
        FOR UPDATE`,
      [targetId],
    );
    if (!beforeRows[0]) throw new NotFoundError("User not found", { userId: targetId });
    const before = beforeRows[0] as UserRow;
    // Checked under the row lock so concurrent self-edits see each other.
    if (enforceProfileLock) await assertProfileEditAllowed(client, before, patch);

    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [field, value] of entries) {
      const column = COLUMN_BY_FIELD[field];
      if (!column) throw new BadRequestError(`Unknown field: ${field}`);
      values.push(value);
      sets.push(`${column} = $${values.length}`);
    }
    values.push(targetId);
    let { rows: afterRows } = await client.query(
      `UPDATE users SET ${sets.join(", ")} WHERE id = $${values.length} RETURNING *`,
      values,
    );
    if (
      entries.some(([field]) => field === "foodIntolerances" || field === "foodIntoleranceNotes")
    ) {
      ({ rows: afterRows } = await client.query(
        `UPDATE users
            SET dietary_data_state = CASE
                  WHEN cardinality(food_intolerances) > 0
                    OR NULLIF(BTRIM(food_intolerance_notes), '') IS NOT NULL
                  THEN 'present'
                  ELSE 'not_provided'
                END,
                -- #933: the person's own dietary save is an answer, even an empty
                -- one; a staff edit is not their confirmation.
                dietary_confirmed_at = CASE WHEN $2 THEN now() ELSE dietary_confirmed_at END
          WHERE id = $1
          RETURNING *`,
        [targetId, actorId === targetId],
      ));
    }
    const after = afterRows[0] as UserRow;

    // H7/H53: audit staff edits of somebody else's profile. Self-edits of
    // benign fields don't need an audit row.
    if (actorId !== targetId) {
      const beforeAudit: Record<string, unknown> = {};
      const afterAudit: Record<string, unknown> = {};
      for (const [field] of entries) {
        const column = COLUMN_BY_FIELD[field];
        if (!column) continue;
        beforeAudit[column] = (before as unknown as Record<string, unknown>)[column];
        afterAudit[column] = (after as unknown as Record<string, unknown>)[column];
      }
      await audit(client, {
        actorId,
        entityType: "user",
        entityId: targetId,
        action: "profile_update",
        source,
        before: beforeAudit,
        after: afterAudit,
      });
    }
    return after;
  });
}

/**
 * Owner decision on the object-first IA (H8, H22, H25): scanning volunteers
 * find people in the same People list, with only the fields a desk needs.
 */
const USER_LIST_CAPABILITIES = [
  CAPABILITIES.USERS_READ,
  CAPABILITIES.ACCREDIT_SCAN,
  CAPABILITIES.ACTIVITY_SCAN,
] as const;

export function registerProfileRoutes(app: FastifyInstance): void {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const selfRemovalPreHandler =
    (completionScope: string) =>
    async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
      const idempotencyKey = req.headers["idempotency-key"];
      if (typeof idempotencyKey !== "string" || idempotencyKey.trim().length === 0) {
        throw new BadRequestError("Idempotency-Key is required for account removal.", {
          code: "idempotency_key_required",
        });
      }
      // Use the identity-free completion scope from the first insert. Removal
      // may revoke the session before Fastify's onSend hook runs, so retries
      // must be able to replay the boolean result without authentication.
      req.idempotencyScope = completionScope;
      if (await replayCompletedIdempotency(req, reply, completionScope)) return;
      await assertActiveAuthenticatedUser(req);
      await idempotencyGuard(req, reply);
      if (req.idempotency) req.idempotency.preserveOnFailure = true;
    };
  const selfRemovalCancellationPreHandler = async (
    req: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> => {
    const idempotencyKey = req.headers["idempotency-key"];
    // Keep cancellation replay rows user-scoped just like every other
    // mutation when a client supplies a key. The request may be retried after
    // the account returns to `active`, so the guard must replay before the
    // state check in the route. Keep the key optional for existing recovery
    // clients; keyed callers receive the stronger replay guarantee.
    if (typeof idempotencyKey === "string" && idempotencyKey.trim().length > 0) {
      req.idempotencyScope = `POST /api/me/anonymize/cancel u:${req.userId ?? "anon"}`;
    }
    await assertAuthenticatedProfileUser(req);
    await idempotencyGuard(req, reply);
  };
  const adminRemovalIdempotency = async (
    req: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> => {
    // Keep target-bearing admin idempotency rows addressable for scrubbing.
    // The normal guard uses the route template for compatibility with other
    // mutations; these account-removal rows are deleted with the target.
    req.idempotencyScope = `${req.method} ${req.url} u:${req.userId ?? "anon"}`;
    await idempotencyGuard(req, reply);
  };

  const adminRemovalAccess = {
    preHandler: [requireCapability(CAPABILITIES.ADMIN_ALL), adminRemovalIdempotency],
    config: routeAccess({
      kind: "capability",
      capability: CAPABILITIES.ADMIN_ALL,
      edition: "global",
    }),
  };

  api.get(
    "/api/me",
    {
      // A pending-exit account can sign in only to recover/cancel the
      // request or sign out. All event operations still require an active
      // account/capability; this route exposes the recovery state itself.
      preHandler: assertAuthenticatedProfileUser,
      config: routeAccess({ kind: "authenticated" }),
      schema: {
        description:
          "The caller's own profile, illustrative role, effective capabilities (H8), " +
          "the isEnterpriseJudge/isSponsorRep association facts nav uses for multi-capability " +
          "accounts (H55), whether they currently hold role-derived event access, whether they have a project/queue entry of their own " +
          "(drives hiding the My project/My queue nav items, issue #424), mobile " +
          "entry eligibility, and the caller's complete assigned-role set (H8) alongside " +
          "the single highest-visible `visibleRoleName` shown elsewhere. Everything edition-dependent (roles, capabilities, event access, project/queue facts, `attendanceKind`) is resolved for the viewed edition (`X-Edition`, else the current one): a person with no role there looks like someone who has not applied, while profile and preferences stay global. `edition` is that edition (`eventKey`, `name`, `status`, `isCurrent`). `attendanceKind` is derived from the viewed edition's evidence, with participant confirmation taking precedence over mentor, sponsor and staff. `pendingProfileTasks` " +
          "(#933) lists what to ask for on next entry: `dietary` when the caller has event access " +
          "but never gave an explicit dietary answer and the profile is not locked (H7), `meal_plan` when a sponsor representative " +
          "has an open offered meal without an answer. `pendingRsvps` is true for any unanswered, unlocked offered activity or meal and drives the general RSVP prompt on current clients. `eventTimezone` (H45/H47) is the event's IANA timezone: web and mobile show and accept every date and time in that zone, not the device's. All derived fields come from one repeatable-read database snapshot; event access is true only for an active, non-anonymized account with an assigned non-deleted event-bearing role.",
        summary: "Get my profile",
        response: {
          200: userResponseSchema.extend({
            // H8 full-replacement: the caller's badge/wallet/scanner display
            // label IS simply their highest-visible role's name — no
            // separate category. Same field name/shape /api/users/:id
            // exposes for any other user.
            visibleRoleName: z.string().nullable(),
            // Effective capabilities (H8) so the web/mobile UI can gate by
            // capability, never by the illustrative role (H55). Authoritative
            // enforcement still happens on every guarded route server-side.
            capabilities: z.array(z.string()),
            // H8: the caller's FULL assigned-role set (highest position
            // first), additive next to `visibleRoleName` (the single highest-visible
            // one). Always the caller's own roles, so system:superadmin is
            // included when they actually hold it — nothing to hide from
            // yourself.
            roles: z.array(assignedRoleSchema),
            // Additive association facts (H55): a multi-capability account
            // (e.g. sponsor rep + enterprise judge) needs both workspaces, which
            // the single-priority `role` above can't represent on its own.
            isEnterpriseJudge: z.boolean(),
            isSponsorRep: z.boolean(),
            // H73: the company of a representative of exactly one; its page
            // is their "My company" destination.
            soleSponsorEnterpriseId: z.number().int().nullable(),
            // An active, non-anonymized account with any assigned, non-deleted
            // role whose eventAccess=true — drives ticket/wallet exposure and
            // mobile-app entry.
            hasEventAccess: z.boolean(),
            // issue #424: My project/My queue nav items are hidden until the
            // caller actually has one — visible-but-empty misleads sponsors
            // and participants who hold the capability but nothing to show.
            hasProject: z.boolean(),
            hasQueueItems: z.boolean(),
            // My project stays visible without a project yet when H19
            // self-creation is currently open to this caller — otherwise
            // hiding it would remove their only entry point to create one.
            canCreateProject: z.boolean(),
            // H7: once an application is accepted, name/shirt-size/dietary
            // fields are no longer self-editable — the web/mobile settings
            // form greys them out and points the participant at staff.
            profileLocked: z.boolean(),
            // H7: dietary data stays editable after acceptance only until the
            // first answer is ever written; from then on only staff change it.
            dietaryLocked: z.boolean(),
            hasStatisticsPanels: z.boolean(),
            // #933: profile data the client should ask for on next entry.
            pendingProfileTasks: z.array(z.enum(PENDING_PROFILE_TASKS)),
            pendingRsvps: z.boolean(),
            // H51: people with event access are asked once, on web and mobile,
            // which channels reach them (email is opt-in for queue, reminders
            // and challenges); false once answered on any device.
            notificationOnboardingRequired: z.boolean(),
            // H45/H47: the event's IANA timezone. Every datetime web and mobile
            // show or accept is this wall clock, never the device's; readable by
            // any signed-in account (no capability), unlike GET /api/event.
            eventTimezone: z.string(),
            attendanceKind: z.enum(["participant", "mentor", "sponsor", "staff"]).nullable(),
            // Multi-edition: the edition the response is scoped to (X-Edition
            // or the current one).
            edition: z
              .object({
                eventKey: z.string(),
                name: z.string(),
                status: z.enum(["draft", "active", "closed"]),
                isCurrent: z.boolean(),
              })
              .nullable(),
          }),
        },
      },
    },
    async (req) => {
      const userId = req.userId as number;
      // One repeatable-read snapshot; set by BEGIN because the edition scope
      // runs a statement first (docs/multi-edition-plan.md).
      const profile = await withTransaction(
        async (client) => {
          const row = await fetchUser(client, userId, true);
          const capabilities = await getEffectiveCapabilities(
            createAuthorizationContext(userId, client),
          );
          const membership = await computeMembershipFlags(client, userId);
          const hasProject = await hasMyProject(userId, client);
          const hasQueueItems = await hasMyQueueItems(userId, client);
          const canCreateProject = await canCreateMyProject(userId, client);
          const profileLocked = await hasAcceptedApplication(client, userId);
          const hasStatisticsPanels = await readHasStatisticsPanels(client, userId);
          const removalStatus: PendingAccountRemovalStatus =
            row.account_state === "active"
              ? { status: "active" }
              : await getPendingAccountRemovalStatus(client, userId);
          const roles = await getAssignedRoles(client, userId);
          const eventAccess = await hasEventAccess(client, userId);
          const eventTimezone = await getEventTimezone(client);
          const currentAttendanceKind = await attendanceKind(client, userId);
          const scopedEdition = await readScopedEdition(client);
          // H7: after acceptance dietary data may be written once; any recorded answer
          // locks it, so a locked profile is never asked and only staff change it.
          const dietaryLocked =
            profileLocked &&
            (row.dietary_confirmed_at !== null || row.dietary_data_state === "present");
          const onboarding = await readOnboarding(client, userId);
          const pendingProfileTasks = pendingTasksFor({
            eventAccess,
            dietaryLocked,
            isSponsorRep: membership.isSponsorRep,
            onboarding,
          });
          return {
            ...serializeUser(row, removalStatus),
            visibleRoleName: roles.find((r) => r.isVisible)?.name ?? null,
            capabilities: [...capabilities],
            roles,
            ...membership,
            hasEventAccess: eventAccess,
            hasProject,
            hasQueueItems,
            canCreateProject,
            profileLocked,
            dietaryLocked,
            hasStatisticsPanels,
            pendingProfileTasks,
            pendingRsvps: eventAccess && onboarding.pendingRsvps,
            notificationOnboardingRequired: eventAccess && row.notification_onboarded_at === null,
            eventTimezone,
            attendanceKind: currentAttendanceKind,
            edition: scopedEdition
              ? {
                  eventKey: scopedEdition.key,
                  name: scopedEdition.name,
                  status: scopedEdition.status,
                  isCurrent: scopedEdition.isCurrent,
                }
              : null,
          };
        },
        { snapshotRead: true },
      );
      return profile;
    },
  );

  api.patch(
    "/api/me",
    {
      preHandler: requireAuth,
      // H1: account/profile setup is allowed before primary-email
      // verification; event transactions are guarded by the shared default.
      config: routeAccess({ kind: "authenticated", emailVerification: "none", edition: "global" }),
      schema: {
        summary: "Update my profile",
        description:
          "Self-service profile edit. H7: once an application has been accepted, changing name, " +
          "surname, shirt size or dietary data is 409 `profile_locked` (resubmitting unchanged " +
          "values is allowed); dietary data is the exception until a first answer is recorded, which then locks it. Sending `foodIntolerances` or `foodIntoleranceNotes` records an " +
          "explicit dietary answer (#933) — an empty list counts — and clears the `dietary` " +
          "pending profile task.",
        body: selfPatchSchema,
        response: { 200: userResponseSchema },
      },
    },
    async (req) => {
      const userId = req.userId as number;
      const after = await applyUserPatch(userId, userId, req.body, "web", {
        enforceProfileLock: true,
      });
      return serializeUser(after);
    },
  );

  api.get(
    "/api/me/removal-eligibility",
    {
      preHandler: requireAuth,
      config: routeAccess({ kind: "authenticated" }),
      schema: {
        description:
          "H54 self-service preflight: whether the caller can delete their own account outright, " +
          "or whether it can only be anonymized on request (retained history) — never both.",
        summary: "Get my account-removal eligibility",
        response: { 200: removalEligibilityResponseSchema },
      },
    },
    async (req) => getAccountRemovalEligibility(pool, req.userId as number),
  );

  api.get(
    "/api/me/removal-status",
    {
      preHandler: assertAuthenticatedProfileUser,
      config: routeAccess({ kind: "authenticated", emailVerification: "none" }),
      schema: {
        summary: "Get my account-removal recovery status",
        description:
          "Returns the server-authoritative pending-exit state used by the login recovery surface. A pending request can be canceled only before the exit or fixed recovery deadline.",
        response: { 200: accountRemovalStatusResponseSchema },
      },
    },
    async (req) => getPendingAccountRemovalStatus(pool, req.userId as number),
  );

  api.post(
    "/api/me/anonymize/cancel",
    {
      preHandler: selfRemovalCancellationPreHandler,
      config: routeAccess({ kind: "authenticated", emailVerification: "none", edition: "global" }),
      schema: {
        summary: "Cancel my pending account anonymization",
        description:
          "Restores an in-venue anonymization request while its participant has not exited and its fixed recovery deadline has not passed.",
        response: { 200: z.object({ status: z.literal("cancelled") }) },
      },
    },
    async (req) =>
      withTransaction((client) =>
        cancelPendingAccountRemoval(client, req.userId as number, req.userId as number),
      ),
  );

  api.post(
    "/api/me/removal-pin",
    {
      preHandler: assertActiveAuthenticatedUser,
      config: routeAccess({ kind: "authenticated", emailVerification: "none", edition: "global" }),
      schema: {
        summary: "Send my account-removal security PIN",
        description:
          "H54 sends a short-lived one-time PIN to a real verified primary email. Synthetic review fixtures may use the deployment's configured static review PIN; an unverified real account must re-enter its current password.",
        response: { 200: removalPinResponseSchema },
      },
    },
    async (req) => withTransaction((client) => issueRemovalPin(client, req.userId as number)),
  );

  // Self-service deletion (H54). The server chooses the mode from the locked
  // operational-history boundary; the mobile client never infers it from a
  // badge flag or cached profile. A fresh account is fully deleted.
  api.delete(
    "/api/me",
    {
      preHandler: selfRemovalPreHandler("DELETE /api/me removal-complete"),
      // Account removal is a security/privacy lifecycle action, not an event
      // transaction, so an unverified account may still use it (H1, H54) after
      // proving possession of its current credential.
      config: routeAccess({ kind: "authenticated", emailVerification: "none", edition: "global" }),
      schema: {
        description:
          "H54 self-service full deletion. The server chooses this only before canonical accreditation; an inconsistent open door record may wait for a valid exit. Unverified real accounts must re-enter their current password.",
        summary: "Delete my account",
        body: optionalRemovalPinBodySchema,
        response: { 200: removalCompletedResponseSchema, 202: removalPendingResponseSchema },
      },
    },
    async (req, reply) => {
      const userId = req.userId as number;
      const result = await runAccountRemoval({
        targetId: userId,
        actorId: userId,
        source: "self_service",
        requestedAction: "delete",
        securityPin: req.body?.securityPin,
        reauthenticationPassword: req.body?.reauthenticationPassword,
        sessionToken: await sessionTokenFromRequest(req),
        preserveIdempotency: req.idempotency
          ? {
              key: req.idempotency.key,
              scope: req.idempotency.scope,
              completionScope: "DELETE /api/me removal-complete",
            }
          : undefined,
      });
      if (req.idempotency) req.idempotency.scope = "DELETE /api/me removal-complete";
      if (result.status !== "completed") {
        reply.code(202);
        return result;
      }
      if (!result.deleted) {
        throw new ConflictError(
          "This account must be anonymized because it has operational history.",
        );
      }
      return result;
    },
  );

  // Irreversible participant self-service anonymization (H54). The explicit
  // confirmation body keeps a replayed/malformed request from becoming a
  // destructive action, while the authenticated /me path prevents IDOR.
  api.post(
    "/api/me/anonymize",
    {
      preHandler: selfRemovalPreHandler("POST /api/me/anonymize removal-complete"),
      config: routeAccess({ kind: "authenticated", emailVerification: "none", edition: "global" }),
      schema: {
        summary: "Anonymize my data and close my account",
        description:
          "H54 irreversible self-service anonymization. The request is accepted immediately; when the participant is inside, finalization waits for a valid exit. Unverified real accounts must re-enter their current password.",
        body: z
          .object({
            confirm: z.literal(true),
            securityPin: z
              .string()
              .regex(/^\d{6}$/)
              .optional(),
            reauthenticationPassword: z.string().min(1).max(128).optional(),
          })
          .strict(),
        response: { 200: removalCompletedResponseSchema, 202: removalPendingResponseSchema },
      },
    },
    async (req, reply) => {
      const userId = req.userId as number;
      const result = await runAccountRemoval({
        targetId: userId,
        actorId: userId,
        source: "self_service",
        requestedAction: "anonymize",
        securityPin: req.body.securityPin,
        reauthenticationPassword: req.body.reauthenticationPassword,
        sessionToken: await sessionTokenFromRequest(req),
        preserveIdempotency: req.idempotency
          ? {
              key: req.idempotency.key,
              scope: req.idempotency.scope,
              completionScope: "POST /api/me/anonymize removal-complete",
            }
          : undefined,
      });
      if (req.idempotency) req.idempotency.scope = "POST /api/me/anonymize removal-complete";
      if (result.status !== "completed") {
        reply.code(202);
        return result;
      }
      if (!result.anonymized) {
        throw new ConflictError("This account has no operational history to anonymize.");
      }
      return result;
    },
  );

  api.get(
    "/api/users",
    {
      preHandler: requireAnyCapability(...USER_LIST_CAPABILITIES),
      config: routeAccess({ kind: "capability", anyOf: USER_LIST_CAPABILITIES }),
      schema: {
        summary: "List and search users",
        description:
          '`q` matches name, surname, "name surname"/"surname name", email, badge id, or DNI as a case-insensitive, accent-insensitive substring. `image` is the authenticated account-photo route (#934), or null without a photo. `users:read` gets every field. A scanning volunteer (`accredit:scan` or `activity:scan`) without `users:read` gets only what finding someone at a desk needs: id, name, surname, image, badge id, visible role name and confirmed-spot flag; email, language, shirt size, diet, application status, test-account flag and join date are left out.',
        querystring: z.object({
          q: z.string().optional(),
          limit: z.coerce.number().int().min(1).max(200).default(50),
          offset: z.coerce.number().int().min(0).default(0),
        }),
        response: {
          200: z.object({
            users: z.array(
              z.object({
                id: z.number(),
                email: z.string().optional(),
                emailVerified: z.boolean().optional(),
                name: z.string().nullable(),
                surname: z.string().nullable(),
                image: z.string().nullable(),
                badgeId: z.string().nullable(),
                visibleRoleName: z.string().nullable(),
                language: z.string().optional(),
                shirtSize: z.string().nullable().optional(),
                foodIntolerances: z.array(z.number()).optional(),
                foodIntoleranceNotes: z.string().nullable().optional(),
                applicationStatus: z.string().nullable().optional(),
                confirmedSpot: z.boolean(),
                isTestAccount: z.boolean().optional(),
                createdAt: z.string().optional(),
              }),
            ),
            total: z.number(),
          }),
        },
      },
    },
    async (req) => {
      const { q, limit, offset } = req.query;
      const fullRead = await userHasCapability(
        getRequestAuthorizationContext(req),
        CAPABILITIES.USERS_READ,
      );
      const needle = q?.trim().replace(/\s+/g, " ") || null;
      const filter = needle ? likeTokens(needle) : null;
      // `unaccent` makes name/surname matching accent-insensitive.
      const where = filter
        ? `WHERE account_state = 'active' AND anonymized_at IS NULL
             AND is_test_account = false
             AND (${matchesAllTokens("concat_ws(' ', name, surname, email, badge_id, dni)", "$1")}
              OR ${matchesAllTokens("concat_ws(' ', surname, name)", "$1")})`
        : `WHERE account_state = 'active' AND anonymized_at IS NULL
             AND is_test_account = false`;
      const args = filter ? [filter, limit, offset] : [limit, offset];
      const p = filter ? 2 : 1;
      // H8 full-replacement: a user's badge/wallet/scanner display label is
      // simply their highest-visible role name — resolved in this same query
      // via a single join against the bulk-resolution view (avoids an N+1 of
      // getHighestVisibleRoleName() calls), the same view logistics/stats.ts
      // and scanner-sync.ts use.
      const { rows } = await pool.query<UserRow & { role: string | null }>(
        `SELECT u.id, u.email, u.email_verified, u.name, u.surname, u.photo_key, u.badge_id, u.language,
                u.shirt_size, u.food_intolerances, u.food_intolerance_notes,
                u.is_test_account, u.created_at,
                uern.role_name AS role
           FROM users u
           LEFT JOIN user_effective_role_name uern ON uern.user_id = u.id
           ${where}
           ORDER BY u.created_at DESC, u.id DESC LIMIT $${p} OFFSET $${p + 1}`,
        args,
      );
      const { rows: countRows } = await pool.query(
        `SELECT count(*)::int AS n FROM users ${where}`,
        filter ? [filter] : [],
      );
      const ids = rows.map((r: UserRow) => r.id);
      const { rows: statusRows } =
        ids.length > 0
          ? await pool.query(
              `SELECT DISTINCT ON (user_id) user_id, status
                 FROM application_responses
                WHERE user_id = ANY($1::int[])
                ORDER BY user_id,
                  CASE status
                    WHEN 'confirmed' THEN 1
                    WHEN 'accepted' THEN 2
                    WHEN 'accepted_internal' THEN 3
                    WHEN 'declined' THEN 4
                    WHEN 'expired' THEN 5
                    WHEN 'rejected' THEN 6
                    WHEN 'rejected_internal' THEN 7
                    WHEN 'review' THEN 8
                    WHEN 'waitlist' THEN 9
                    WHEN 'waitlist_internal' THEN 9
                    ELSE 10
                  END,
                  id DESC`,
              [ids],
            )
          : { rows: [] };
      const statusByUser = new Map(
        statusRows.map((r: { user_id: number; status: string }) => [r.user_id, r.status]),
      );

      const users = rows.map((r) =>
        fullRead
          ? {
              id: r.id,
              email: r.email,
              emailVerified: r.email_verified,
              name: r.name,
              surname: r.surname,
              image: photoUrl(r.id, r.photo_key),
              badgeId: r.badge_id,
              visibleRoleName: r.role,
              language: r.language,
              shirtSize: r.shirt_size,
              foodIntolerances: r.food_intolerances,
              foodIntoleranceNotes: r.food_intolerance_notes,
              applicationStatus: statusByUser.get(r.id) ?? null,
              confirmedSpot: statusByUser.get(r.id) === "confirmed",
              isTestAccount: r.is_test_account,
              createdAt: r.created_at.toISOString(),
            }
          : {
              id: r.id,
              name: r.name,
              surname: r.surname,
              image: photoUrl(r.id, r.photo_key),
              badgeId: r.badge_id,
              visibleRoleName: r.role,
              confirmedSpot: statusByUser.get(r.id) === "confirmed",
            },
      );

      return {
        users,
        total: countRows[0].n as number,
      };
    },
  );

  api.get(
    "/api/users/:id",
    {
      preHandler: requireCapability(CAPABILITIES.USERS_READ),
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.USERS_READ }),
      schema: {
        summary: "Read a user's profile",
        description:
          "A staff member's view of another user's profile. `visibleRoleName` is the single " +
          "highest-visible role also shown elsewhere; `roles` is that user's complete " +
          "assigned-role set (H8) for a secondary role list — system:superadmin is stripped " +
          "out of it unless the viewer holds PERMISSIONS_MANAGE (irrelevant to an ordinary " +
          "USERS_READ viewer, and never advertised to them). `isSponsorRep` identifies whether " +
          "the sponsor-only meal-plan section applies to this user.",
        params: z.object({ id: z.coerce.number().int() }),
        response: {
          200: userResponseSchema.extend({
            visibleRoleName: z.string().nullable(),
            isSponsorRep: z.boolean(),
            capabilities: z.array(z.string()),
            roles: z.array(assignedRoleSchema),
            attendanceKind: z.enum(["participant", "mentor", "sponsor", "staff"]).nullable(),
          }),
        },
      },
    },
    async (req) => {
      await assertProfileSubjectScope(req.userId as number, req.params.id);
      const row = await fetchUser(pool, req.params.id);
      const [
        visibleRoleName,
        capabilities,
        allRoles,
        canSeeSuperadmin,
        membership,
        currentAttendanceKind,
      ] = await Promise.all([
        getHighestVisibleRoleName(pool, req.params.id),
        getEffectiveCapabilities(createAuthorizationContext(req.params.id)),
        getAssignedRoles(pool, req.params.id),
        userHasCapability(getRequestAuthorizationContext(req), CAPABILITIES.PERMISSIONS_MANAGE),
        computeMembershipFlags(pool, req.params.id),
        attendanceKind(pool, req.params.id),
      ]);
      // H8: system:superadmin is CLI-only and never advertised to a staff
      // viewer browsing someone else's profile unless they themselves manage
      // permissions — it carries no operational meaning to an ordinary
      // USERS_READ viewer beyond "this account has every capability".
      const roles: AssignedRoleSummary[] = canSeeSuperadmin
        ? allRoles
        : allRoles.filter((r) => r.name !== SUPERADMIN_ROLE_NAME);
      return {
        ...serializeUser(row),
        isSponsorRep: membership.isSponsorRep,
        visibleRoleName,
        capabilities: [...capabilities],
        roles,
        attendanceKind: currentAttendanceKind,
      };
    },
  );

  api.get(
    "/api/users/:id/card",
    {
      preHandler: requireAnyCapability(...USER_LIST_CAPABILITIES),
      config: routeAccess({ kind: "capability", anyOf: USER_LIST_CAPABILITIES }),
      schema: {
        summary: "Read a person's desk card",
        description:
          "One row of GET /api/users as a scanning volunteer sees it (H8, H22, H25): id, name, surname, photo route, badge id, visible role name and confirmed-spot flag. It opens the person record for `accredit:scan` and `activity:scan` holders without `users:read`; email, DNI, diet and every other field stay out for every caller. 404 for an unknown, removed or out-of-scope account.",
        params: z.object({ id: z.coerce.number().int() }),
        response: {
          200: z.object({
            id: z.number(),
            name: z.string().nullable(),
            surname: z.string().nullable(),
            image: z.string().nullable(),
            badgeId: z.string().nullable(),
            visibleRoleName: z.string().nullable(),
            confirmedSpot: z.boolean(),
          }),
        },
      },
    },
    async (req) => {
      await assertProfileSubjectScope(req.userId as number, req.params.id);
      const row = await fetchUser(pool, req.params.id);
      const [visibleRoleName, confirmed] = await Promise.all([
        getHighestVisibleRoleName(pool, row.id),
        pool.query(
          `SELECT 1 FROM application_responses WHERE user_id = $1 AND status = 'confirmed' LIMIT 1`,
          [row.id],
        ),
      ]);
      return {
        id: row.id,
        name: row.name,
        surname: row.surname,
        image: photoUrl(row.id, row.photo_key),
        badgeId: row.badge_id,
        visibleRoleName,
        confirmedSpot: (confirmed.rowCount ?? 0) > 0,
      };
    },
  );

  api.get(
    "/api/users/:id/projects",
    {
      preHandler: requireCapability(CAPABILITIES.USERS_READ),
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.USERS_READ }),
      schema: {
        summary: "List a user's projects",
        description: "Staff read (USERS_READ) of the projects the user belongs to.",
        params: z.object({ id: z.coerce.number().int() }),
        response: { 200: z.object({ projects: z.array(userProjectSchema) }) },
      },
    },
    async (req) => {
      await assertProfileSubjectScope(req.userId as number, req.params.id);
      await fetchUser(pool, req.params.id);
      return { projects: await myProjects(req.params.id) };
    },
  );

  api.patch(
    "/api/users/:id",
    {
      preHandler: requireCapability(CAPABILITIES.USERS_WRITE),
      config: routeAccess({
        kind: "capability",
        capability: CAPABILITIES.USERS_WRITE,
        edition: "global",
      }),
      schema: {
        summary: "Update a user's profile",
        description:
          "Staff edit (USERS_WRITE) of the wider profile field set. Audited in the same transaction (H53).",
        params: z.object({ id: z.coerce.number().int() }),
        body: staffPatchSchema,
        response: { 200: userResponseSchema },
      },
    },
    async (req) => {
      await assertProfileSubjectScope(req.userId as number, req.params.id);
      const after = await applyUserPatch(req.params.id, req.userId as number, req.body, "admin");
      return serializeUser(after);
    },
  );

  api.put(
    "/api/users/:id/attendee-role",
    {
      preHandler: requireCapability(CAPABILITIES.USERS_WRITE),
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.USERS_WRITE }),
      schema: {
        params: z.object({ id: z.coerce.number().int() }),
        body: attendeeRoleBody,
        summary: "Set an attendee type manually",
        description:
          "Classify an attendee as participant or mentor by granting the matching seeded Mentor/Participant role (H8) — an auditable, explicit staff action, distinct from a capability-bearing permission role. The role's eventAccess setting controls ticket issuance. Re-classifying replaces whichever of the two roles this action previously granted.",
        response: {
          200: z.object({ role: z.enum(["participant", "mentor"]), ticketIssued: z.boolean() }),
        },
      },
    },
    async (req) => {
      await assertProfileSubjectScope(req.userId as number, req.params.id);
      const result = await withTransaction(async (client) => {
        await lockRoleGraph(client);
        const { rows } = await client.query(
          `SELECT id FROM users
            WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
            FOR UPDATE`,
          [req.params.id],
        );
        if (!rows[0]) throw new NotFoundError("User not found", { userId: req.params.id });
        await assignAttendeeRole(client, req.params.id, req.body.role, req.userId as number);
        const ticketAccess = await reconcileTicketAccess(client, req.params.id);
        await audit(client, {
          actorId: req.userId,
          entityType: "user",
          entityId: req.params.id,
          action: "attendee_role_set",
          source: "admin",
          after: { role: req.body.role },
        });
        return { role: req.body.role, ticketIssued: ticketAccess.eventAccess, ticketAccess };
      });
      if (result.ticketAccess.voidedPassIds.length > 0) {
        // A classification change can also be a last-role removal in a
        // customized installation; keep installed ticket passes in sync.
        await enqueueWalletSync(result.ticketAccess.voidedPassIds);
      }
      return { role: result.role, ticketIssued: result.ticketIssued };
    },
  );

  api.get(
    "/api/users/:id/removal-eligibility",
    {
      preHandler: requireCapability(CAPABILITIES.ADMIN_ALL),
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.ADMIN_ALL }),
      schema: {
        description:
          "Read-only H54 preflight selecting the one safe account-removal action from retained references.",
        summary: "Get account-removal eligibility",
        params: z.object({ id: z.coerce.number().int() }),
        response: { 200: removalEligibilityResponseSchema },
      },
    },
    async (req) => {
      const targetId = req.params.id;
      await assertProfileSubjectScope(req.userId as number, targetId);
      if (targetId === req.userId) {
        throw new BadRequestError("You can't remove your own account");
      }
      await fetchUser(pool, targetId);
      return getAccountRemovalEligibility(pool, targetId);
    },
  );

  // Admin hard-delete (H54). The same locked server-side boundary is used as
  // for /api/me; this endpoint is only the staff form of the fresh-account
  // action and cannot be used to bypass anonymous retention.
  api.delete(
    "/api/users/:id",
    {
      ...adminRemovalAccess,
      schema: {
        summary: "Delete a user account",
        description:
          "Admin removal (ADMIN_ALL) of another account. Answers 202 while external cleanup is pending; refuses the caller's own account (H54).",
        params: z.object({ id: z.coerce.number().int() }),
        response: { 200: removalCompletedResponseSchema, 202: removalPendingResponseSchema },
      },
    },
    async (req, reply) => {
      const targetId = req.params.id;
      await assertProfileSubjectScope(req.userId as number, targetId);
      if (targetId === req.userId) {
        throw new BadRequestError("You can't delete your own account");
      }
      const result = await runAccountRemoval({
        targetId,
        actorId: req.userId as number,
        source: "admin",
        requestedAction: "delete",
      });
      if (result.status !== "completed") {
        reply.code(202);
        return result;
      }
      if (!result.deleted) {
        throw new ConflictError("This account has operational history; anonymize it instead.");
      }
      return result;
    },
  );

  // Change a user's PRIMARY email — staff utility (USERS_WRITE). `users.email`
  // is a plain UNIQUE column, NOT a foreign key target: credential login keys
  // the accounts row on user_id (accounts.account_id is the user id as text),
  // and sessions/accounts reference users(id). So this is a single-column
  // update — no cascading FK work — guarded by the primary-email uniqueness
  // constraint. Audited (H53).
  api.patch(
    "/api/users/:id/email",
    {
      preHandler: requireCapability(CAPABILITIES.USERS_WRITE),
      config: routeAccess({
        kind: "capability",
        capability: CAPABILITIES.USERS_WRITE,
        edition: "global",
      }),
      schema: {
        summary: "Change a user's email",
        description:
          "Staff correction (USERS_WRITE) of the primary email. For another account, every role it holds must be unprotected, sit below the caller's highest role and grant only capabilities the caller holds (H8). The new address counts as verified, the account's other sessions and pending password-reset links are revoked, an address already in use is a conflict, and the change is audited (H53).",
        params: z.object({ id: z.coerce.number().int() }),
        body: z.object({ email: z.string().email() }).strict(),
        response: { 200: userResponseSchema },
      },
    },
    async (req) => {
      const targetId = req.params.id;
      await assertProfileSubjectScope(req.userId as number, targetId);
      const email = req.body.email.trim().toLowerCase();
      const actorId = req.userId as number;
      const sessionToken = await sessionTokenFromRequest(req);
      const after = await withTransaction(async (client) => {
        await lockRoleGraph(client);
        // H8: controlling an account's address means controlling its roles.
        if (targetId !== actorId) {
          const roles = await getAssignedRoles(client, targetId);
          const { rows: protectedRoles } = await client.query<{ name: string }>(
            `SELECT name FROM roles WHERE id = ANY($1::int[]) AND is_protected LIMIT 1`,
            [roles.map((role) => role.id)],
          );
          if (protectedRoles[0]) {
            assertNotProtectedRole({ isProtected: true, name: protectedRoles[0].name });
          }
          await requireRoleAssignmentAuthorityMany(client, actorId, roles);
        }
        const { rows: beforeRows } = await client.query(
          `SELECT * FROM users
            WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
            FOR UPDATE`,
          [targetId],
        );
        if (!beforeRows[0]) throw new NotFoundError("User not found", { userId: targetId });
        const before = beforeRows[0] as UserRow;
        if (before.email === email) return before; // idempotent no-op

        const { rows: primaryClash } = await client.query(
          `SELECT id FROM users WHERE email = $1 AND id <> $2 LIMIT 1`,
          [email, targetId],
        );
        if (primaryClash.length > 0) {
          throw new ConflictError("That email already belongs to another account", { email });
        }
        // The admin is asserting the corrected address, so it counts as verified
        // (mirrors how staff-set contact data is trusted elsewhere in H7).
        const { rows: afterRows } = await client.query(
          `UPDATE users SET email = $2, email_verified = true WHERE id = $1 RETURNING *`,
          [targetId, email],
        );
        await client.query(
          `DELETE FROM sessions WHERE user_id = $1 AND token IS DISTINCT FROM $2`,
          [targetId, sessionToken],
        );
        await client.query(
          `DELETE FROM verifications WHERE value = $1 AND identifier LIKE 'reset-password:%'`,
          [String(targetId)],
        );
        await audit(client, {
          actorId: req.userId,
          entityType: "user",
          entityId: targetId,
          action: "primary_email_changed",
          source: "admin",
          before: { email: before.email },
          after: { email },
        });
        return afterRows[0] as UserRow;
      });
      return serializeUser(after);
    },
  );

  // Admin anonymization (H54). It uses the same transaction as self-service;
  // there is no in-place synthetic user row and no identity lookup table.
  api.post(
    "/api/users/:id/anonymize",
    {
      ...adminRemovalAccess,
      schema: {
        summary: "Anonymize a user account",
        description:
          "Admin anonymization (ADMIN_ALL) of another account; refuses the caller's own account and accounts with no operational history to anonymize (H54).",
        params: z.object({ id: z.coerce.number().int() }),
        response: { 200: removalCompletedResponseSchema, 202: removalPendingResponseSchema },
      },
    },
    async (req, reply) => {
      const targetId = req.params.id;
      await assertProfileSubjectScope(req.userId as number, targetId);
      if (targetId === req.userId) {
        throw new BadRequestError("Use the self-service account action for your own account");
      }
      const result = await runAccountRemoval({
        targetId,
        actorId: req.userId as number,
        source: "admin",
        requestedAction: "anonymize",
      });
      if (result.status !== "completed") {
        reply.code(202);
        return result;
      }
      if (!result.anonymized) {
        throw new ConflictError("This account has no operational history to anonymize.");
      }
      return result;
    },
  );

  // A user's physical history (H24-H26): activity/meal passes, badge check-ins
  // and door in/out scans — what the profile's "Activity" tab shows. Meals are
  // activities (activity.category = 'meal'), so a repeated meal shows as
  // multiple passes. Staff read (USERS_READ).
  api.get(
    "/api/users/:id/activity",
    {
      preHandler: requireCapability(CAPABILITIES.USERS_READ),
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.USERS_READ }),
      schema: {
        summary: "Read a user's activity history",
        description:
          "Staff read (USERS_READ) of the user's activity and meal passes, badge check-ins and door scans (H24-H26).",
        params: z.object({ id: z.coerce.number().int() }),
        response: {
          200: z.object({
            passes: z.array(
              z.object({
                id: z.number(),
                activityName: z.string(),
                category: z.string(),
                loggedAt: z.string(),
                notes: z.string().nullable(),
              }),
            ),
            checkIns: z.array(
              z.object({
                id: z.number(),
                badgeId: z.string().nullable(),
                method: z.string(),
                checkedInAt: z.string(),
              }),
            ),
            doorScans: z.array(
              z.object({
                id: z.number(),
                kind: z.string(),
                scannedAt: z.string(),
              }),
            ),
          }),
        },
      },
    },
    async (req) => {
      const id = req.params.id;
      await assertProfileSubjectScope(req.userId as number, id);
      await fetchUser(pool, id); // 404 if the user doesn't exist
      const [passes, checkIns, doorScans] = await Promise.all([
        pool
          .query(
            `SELECT al.id, a.name AS activity_name, a.category, al.logged_at, al.notes
               FROM activity_logs al JOIN activities a ON a.id = al.activity_id
              WHERE al.user_id = $1 ORDER BY al.logged_at DESC LIMIT 500`,
            [id],
          )
          .then((r) =>
            r.rows.map(
              (x: {
                id: number;
                activity_name: string;
                category: string;
                logged_at: Date;
                notes: string | null;
              }) => ({
                id: x.id,
                activityName: x.activity_name,
                category: x.category,
                loggedAt: x.logged_at.toISOString(),
                notes: x.notes,
              }),
            ),
          ),
        pool
          .query(
            `SELECT id, badge_id, check_in_method, checked_in_at
               FROM check_in_logs WHERE user_id = $1 ORDER BY checked_in_at DESC LIMIT 200`,
            [id],
          )
          .then((r) =>
            r.rows.map(
              (x: {
                id: number;
                badge_id: string | null;
                check_in_method: string;
                checked_in_at: Date;
              }) => ({
                id: x.id,
                badgeId: x.badge_id,
                method: x.check_in_method,
                checkedInAt: x.checked_in_at.toISOString(),
              }),
            ),
          ),
        pool
          .query(
            `SELECT id, kind, scanned_at
               FROM time_logs WHERE user_id = $1 ORDER BY scanned_at DESC LIMIT 200`,
            [id],
          )
          .then((r) =>
            r.rows.map((x: { id: number; kind: string; scanned_at: Date }) => ({
              id: x.id,
              kind: x.kind,
              scannedAt: x.scanned_at.toISOString(),
            })),
          ),
      ]);
      return { passes, checkIns, doorScans };
    },
  );

  // A user's application responses (D): what the admin panel's "Applications" tab
  // shows (H7). Review visibility follows the application response detail (H13).
  api.get(
    "/api/users/:id/responses",
    {
      preHandler: requireCapability(CAPABILITIES.USERS_READ),
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.USERS_READ }),
      schema: {
        summary: "List a user's application responses",
        description:
          "Lists a user’s application responses and staff notes (USERS_READ). Application reviewers and decision makers see their own reviews. APPLICATIONS_MANAGE grants visibility of all reviews to those callers (H13).",
        params: z.object({ id: z.coerce.number().int() }),
        response: {
          200: z.object({
            responses: z.array(
              z.object({
                id: z.number(),
                applicationId: z.number(),
                applicationName: z.string(),
                applicationGrantedRoleName: z.string().nullable(),
                status: z.string(),
                submittedAt: z.string().nullable(),
                confirmedAt: z.string().nullable(),
                declinedAt: z.string().nullable(),
                responses: z.record(z.string(), z.unknown()),
                staffNotes: z.string().nullable(),
                reviews: z.array(
                  z.object({
                    authorId: z.number(),
                    score: z.number().nullable(),
                    notes: z.string().nullable(),
                  }),
                ),
                availableActions: z.array(z.string()),
              }),
            ),
          }),
        },
      },
    },
    async (req) => {
      const userId = req.params.id;
      await assertProfileSubjectScope(req.userId as number, userId);
      // Verify user exists
      await fetchUser(pool, userId);
      const context = getRequestAuthorizationContext(req);
      const canReadReviews =
        (await userHasCapability(context, CAPABILITIES.APPLICATIONS_REVIEW)) ||
        (await userHasCapability(context, CAPABILITIES.APPLICATIONS_DECIDE));
      const canViewAllReviews =
        canReadReviews && (await userHasCapability(context, CAPABILITIES.APPLICATIONS_MANAGE));

      const { rows: responseRows } = await pool.query(
        `SELECT r.*, u.notes AS staff_notes, a.name AS app_name,
                ${grantedRoleNameSql("a", "app_granted_role_name")},
                COALESCE(
                  jsonb_agg(
                    jsonb_build_object(
                      'authorId', ar.author_id,
                      'score', ar.score,
                      'notes', ar.notes
                    ) ORDER BY ar.author_id
                  ) FILTER (WHERE ar.response_id IS NOT NULL),
                  '[]'::jsonb
                ) AS reviews
         FROM application_responses r
         JOIN applications a ON a.id = r.application_id
         JOIN users u ON u.id = r.user_id
         LEFT JOIN applicant_reviews ar
           ON ar.response_id = r.id AND ($2::boolean OR ar.author_id = $3::integer)
         WHERE r.user_id = $1
         GROUP BY r.id, a.id, u.notes
         ORDER BY r.id DESC`,
        [userId, canViewAllReviews, canReadReviews ? req.userId : null],
      );

      const responses = responseRows.map((row: Record<string, unknown>) => {
        const reviews = row.reviews as Array<{
          authorId: number;
          score: number | null;
          notes: string | null;
        }>;
        return {
          id: row.id as number,
          applicationId: row.application_id as number,
          applicationName: row.app_name as string,
          applicationGrantedRoleName: (row.app_granted_role_name as string | null) ?? null,
          status: row.status as string,
          submittedAt: row.submitted_at ? (row.submitted_at as Date).toISOString() : null,
          confirmedAt: row.confirmed_at ? (row.confirmed_at as Date).toISOString() : null,
          declinedAt: row.declined_at ? (row.declined_at as Date).toISOString() : null,
          responses: row.responses as Record<string, unknown>,
          staffNotes: (row.staff_notes as string | null) ?? null,
          reviews,
          availableActions: computeAvailableActions(row.status as string),
        };
      });

      return { responses };
    },
  );
}
