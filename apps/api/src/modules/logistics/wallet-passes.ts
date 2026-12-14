import { randomBytes } from "node:crypto";
import type pg from "pg";
import { config } from "../../config.js";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { BadRequestError, NotFoundError } from "../../lib/errors.js";
import { getRequestContext } from "../../lib/request-context.js";
import { hasEventAccess } from "../identity/role.js";
import { lockRoleGraph } from "../identity/role-authority.js";

/**
 * Shared `wallet_passes` bookkeeping for both providers (H28). Apple and
 * Google issue their pass content very differently, but "does this user
 * still qualify" and "reuse the active row or issue a fresh one, audited"
 * are identical — factored out so the two provider modules don't duplicate
 * the SELECT ... FOR UPDATE / INSERT / audit dance.
 */

// H28: owned here so the sync worker and Apple push senders need not import the pass builder.
export const PASS_TYPE_IDENTIFIER = config.APPLE_PASS_TYPE_IDENTIFIER ?? "pass.local.hackos";

export type Purpose = "ticket" | "badge";
export type Platform = "apple" | "google";
export type GoogleObjectType = "generic" | "event_ticket";

export interface PassRow {
  id: number;
  user_id: number;
  purpose: Purpose;
  platform: Platform;
  serial_number: string;
  authentication_token: string;
  google_object_id: string | null;
  google_object_type: GoogleObjectType | null;
  status: string;
  update_tag: string;
}

export interface PassIdentity {
  fullName: string;
  barcode: string;
}

export function resolvePassIdentity(
  user: {
    name: string | null;
    surname: string | null;
    badge_id: string | null;
    token: string | null;
  },
  userId: number,
  purpose: Purpose,
): PassIdentity {
  const fullName = [user.name, user.surname].filter(Boolean).join(" ") || `User ${userId}`;
  const barcode = purpose === "ticket" ? user.token : user.badge_id;
  return { fullName, barcode: barcode ?? "" };
}

async function assertEntitled(userId: number, purpose: Purpose): Promise<void> {
  if (purpose === "ticket") {
    // Not a mere row check: `tickets` is permanent once issued (plan/07
    // invariant 7), so re-issuing/refreshing a wallet pass must instead gate
    // on whether the person currently holds real event access.
    if (!(await hasEventAccess(pool, userId))) throw new NotFoundError("Ticket not issued");
    const { rows } = await pool.query(
      `SELECT 1 FROM tickets WHERE user_id = $1 AND event_key = current_edition()`,
      [userId],
    );
    if (!rows[0]) throw new NotFoundError("Ticket not issued");
  } else {
    if (!(await hasEventAccess(pool, userId))) throw new NotFoundError("Badge not issued");
    const b = await pool.query(
      `SELECT CASE WHEN badge_event_key = current_edition() THEN badge_id END AS badge_id
         FROM users
        WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL`,
      [userId],
    );
    if (!b.rows[0]) throw new NotFoundError("User not found");
    if (!b.rows[0].badge_id) throw new BadRequestError("Badge not assigned");
  }
}

async function lockEntitledUser(
  client: pg.PoolClient,
  userId: number,
  purpose: Purpose,
): Promise<void> {
  await lockRoleGraph(client);
  // H54: serialize pass issuance with account removal. The preflight above
  // is only advisory; this row lock is the authoritative state check.
  const activeUser = await client.query(
    `SELECT 1 FROM users
      WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
      FOR UPDATE`,
    [userId],
  );
  if (!activeUser.rows[0]) throw new NotFoundError("User not found");
  if (purpose === "ticket") {
    if (!(await hasEventAccess(client, userId))) throw new NotFoundError("Ticket not issued");
    const ticket = await client.query(
      `SELECT 1 FROM tickets WHERE user_id = $1 AND event_key = current_edition()`,
      [userId],
    );
    if (!ticket.rows[0]) throw new NotFoundError("Ticket not issued");
  } else {
    if (!(await hasEventAccess(client, userId))) throw new NotFoundError("Badge not issued");
    const badge = await client.query(
      `SELECT CASE WHEN badge_event_key = current_edition() THEN badge_id END AS badge_id
         FROM users WHERE id = $1`,
      [userId],
    );
    if (!badge.rows[0]?.badge_id) throw new BadRequestError("Badge not assigned");
  }
}

async function createPassRecord(
  client: pg.PoolClient,
  userId: number,
  purpose: Purpose,
  platform: Platform,
  googleObjectId: string | null,
  googleObjectType: GoogleObjectType | null,
): Promise<PassRow> {
  // The serial is copied to an installed Wallet pass and may outlive the
  // database row. Never encode the internal user id in that external
  // identifier (H54); the random suffix is the only account correlation.
  const serial = `${purpose}-${randomBytes(16).toString("hex")}`;
  const auth = randomBytes(24).toString("base64url");
  const created = await client.query(
    `INSERT INTO wallet_passes
       (user_id, purpose, platform, serial_number, authentication_token,
        google_object_id, google_object_type, update_tag)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id, user_id, purpose, platform, serial_number, authentication_token,
               google_object_id, google_object_type, status, update_tag`,
    [
      userId,
      purpose,
      platform,
      serial,
      auth,
      googleObjectId,
      googleObjectType,
      Date.now().toString(),
    ],
  );
  await audit(client, {
    // H53: a session download is the holder's own action; a scoped link acts
    // for the pass owner; with no request, the system issued it.
    actorId: getRequestContext() ? userId : null,
    actorKind: getRequestContext()
      ? getRequestContext()?.getActorId?.()
        ? "user"
        : "token"
      : "system",
    entityType: "wallet_pass",
    entityId: created.rows[0].id,
    action: "issued",
    after: { purpose, platform, serialNumber: serial, googleObjectId, googleObjectType },
  });
  return created.rows[0];
}

/**
 * Returns the active pass row for (user, purpose, platform), issuing a fresh
 * one if none exists (the previous one may be `voided`, e.g. after badge
 * rotation — the partial unique index in 0500_logistics_offline_wallet_delta
 * allows exactly one non-voided row per (user, purpose, platform)).
 */
export async function ensurePassRecord(
  userId: number,
  purpose: Purpose,
  platform: Platform,
  opts?: { googleObjectId?: string; googleObjectType?: GoogleObjectType },
): Promise<PassRow> {
  await assertEntitled(userId, purpose);

  return withTransaction(async (client) => {
    // Role mutations and pass issuance use the same ordering (role graph,
    // then user row), so a last-role removal cannot race this final
    // entitlement check and issue a fresh ticket pass afterwards.
    await lockEntitledUser(client, userId, purpose);
    const existing = await client.query(
      `SELECT id, user_id, purpose, platform, serial_number, authentication_token,
              google_object_id, google_object_type, status, update_tag
         FROM wallet_passes
        WHERE user_id = $1 AND purpose = $2 AND platform = $3 AND status <> 'voided'
          AND event_key = current_edition()
        FOR UPDATE`,
      [userId, purpose, platform],
    );
    if (existing.rows[0]) return existing.rows[0];

    return createPassRecord(
      client,
      userId,
      purpose,
      platform,
      opts?.googleObjectId ?? null,
      platform === "google" ? (opts?.googleObjectType ?? "generic") : null,
    );
  });
}

/**
 * Returns a Google pass using the requested resource type. Rows created by
 * the original implementation have a GenericObject even for tickets; when
 * one of those tickets is requested again, retire that row and issue a fresh
 * EventTicketObject row so the old external object can be expired safely.
 */
export async function ensureGooglePassRecord(
  userId: number,
  purpose: Purpose,
  googleObjectId: string,
  googleObjectType: GoogleObjectType,
): Promise<{ pass: PassRow; retiredPassIds: number[] }> {
  const existing = await ensurePassRecord(userId, purpose, "google", {
    googleObjectId,
    googleObjectType,
  });
  const existingType = existing.google_object_type ?? "generic";
  if (existingType === googleObjectType) return { pass: existing, retiredPassIds: [] };

  return withTransaction(async (client) => {
    await lockEntitledUser(client, userId, purpose);

    const current = await client.query(
      `SELECT id, user_id, purpose, platform, serial_number, authentication_token,
              google_object_id, google_object_type, status, update_tag
         FROM wallet_passes
        WHERE user_id = $1 AND purpose = $2 AND platform = 'google' AND status <> 'voided'
          AND event_key = current_edition()
        FOR UPDATE`,
      [userId, purpose],
    );
    const row = current.rows[0] as PassRow | undefined;
    if (!row) {
      const pass = await createPassRecord(
        client,
        userId,
        purpose,
        "google",
        googleObjectId,
        googleObjectType,
      );
      return { pass, retiredPassIds: [] };
    }

    if ((row.google_object_type ?? "generic") === googleObjectType) {
      return { pass: row, retiredPassIds: [] };
    }

    await client.query(
      `UPDATE wallet_passes
          SET status = 'voided', last_updated_at = now(),
              update_tag = ((extract(epoch FROM now()) * 1000)::bigint)::text
        WHERE id = $1`,
      [row.id],
    );
    await audit(client, {
      actorId: userId,
      entityType: "wallet_pass",
      entityId: row.id,
      action: "voided",
      before: { purpose, platform: "google", googleObjectId: row.google_object_id },
      reason: "migrate Google Wallet resource type",
    });

    const pass = await createPassRecord(
      client,
      userId,
      purpose,
      "google",
      googleObjectId,
      googleObjectType,
    );
    return { pass, retiredPassIds: [row.id] };
  });
}

/**
 * Bumps every Apple pass's update_tag so `appleChangedSerials` reports them
 * changed on Wallet's next poll. Pass content (event name, venue, back
 * fields, ...) is regenerated fresh from the DB on every fetch (`wallet.ts`'s
 * `passPayload`), so bumping the tag is the only state change needed — the
 * caller still has to push (`enqueueWalletSync`) so devices refetch promptly
 * instead of waiting for their next scheduled poll. Includes voided passes:
 * they're still servable via the webservice re-fetch path and should reflect
 * up-to-date content too.
 */
export async function bumpAllAppleWalletUpdateTags(db: Queryable = pool): Promise<number[]> {
  // H28 / #896: a device cursor is the maximum tag across its passes.
  // Advance beyond all existing Apple tags even when the DB clock lags
  // issuance's Node clock; the row floor also protects concurrent bumps.
  // Numeric casts accept fractional-second tags stored on older voided badge
  // passes; the resulting tag is integer milliseconds.
  const { rows } = await db.query(
    `UPDATE wallet_passes SET update_tag = GREATEST(
        (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
        update_tag::numeric::bigint + 1,
        (SELECT COALESCE(MAX(update_tag::numeric)::bigint, 0) + 1
           FROM wallet_passes WHERE platform = 'apple')
      )::text
      WHERE platform = 'apple' AND event_key = current_edition()
      RETURNING id`,
  );
  return rows.map((r: { id: number }) => r.id);
}

/** Active passes whose provider should receive an event-wide Wallet refresh. */
export async function listActiveWalletPassIds(): Promise<number[]> {
  const { rows } = await pool.query(
    `SELECT id FROM wallet_passes
      WHERE status <> 'voided' AND event_key = current_edition() ORDER BY id`,
  );
  return rows.map((row: { id: number }) => row.id);
}

/**
 * H28: voids a user's active passes of one purpose and returns only those. The
 * new tag is past every Apple device cursor (max tag) and at least one second
 * past the pass's own, so both the serial poll and `If-Modified-Since` see it.
 */
async function voidPasses(
  client: pg.PoolClient,
  userIds: number[],
  purpose: Purpose,
): Promise<number[]> {
  if (!userIds.length) return [];
  const { rows } = await client.query<{ id: number }>(
    `UPDATE wallet_passes
        SET status = 'voided',
            last_updated_at = now(),
            update_tag = GREATEST(
              (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
              update_tag::numeric::bigint + 1000,
              (SELECT COALESCE(MAX(update_tag::numeric)::bigint, 0) + 1
                 FROM wallet_passes WHERE platform = 'apple')
            )::text
      WHERE user_id = ANY($1::int[]) AND purpose = $2 AND status <> 'voided'
        AND event_key = current_edition()
      RETURNING id`,
    [userIds, purpose],
  );
  return rows.map((row) => row.id);
}

/** Badge passes die on badge rotation or removal (H23, H28). */
export function voidBadgePasses(client: pg.PoolClient, userId: number): Promise<number[]> {
  return voidPasses(client, [userId], "badge");
}

/**
 * Voids any active ticket-purpose wallet passes for a user who just lost
 * event access (declined/revoked after confirming). The underlying `tickets`
 * row is untouched (plan/07 invariant 7); this only closes off the wallet pass
 * representation, which the caller then pushes to devices via
 * `enqueueWalletSync`.
 */
export function voidTicketPasses(client: pg.PoolClient, userId: number): Promise<number[]> {
  return voidPasses(client, [userId], "ticket");
}

export function voidTicketPassesMany(client: pg.PoolClient, userIds: number[]): Promise<number[]> {
  return voidPasses(client, userIds, "ticket");
}
