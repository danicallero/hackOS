import { randomBytes } from "node:crypto";
import type pg from "pg";
import { config } from "../../config.js";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { BadRequestError, NotFoundError } from "../../runtime/errors.js";
import { getRequestContext } from "../../runtime/request-context.js";
import { hasEventAccess } from "../access/role.js";
import { lockRoleGraph } from "../access/role-authority.js";

/** H28 */

// H28: lives here so the sync worker and push sender need not import the pass builder.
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
  event_key: string;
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
    // H28: tickets are permanent (plan/07 invariant 7), so gate on current event access.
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
        WHERE id = $1 AND account_state = 'active'`,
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
  // H54: the preflight above is advisory; this row lock is authoritative.
  const activeUser = await client.query(
    `SELECT 1 FROM users
      WHERE id = $1 AND account_state = 'active'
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
  // H54: the serial outlives the row on installed passes, so it never encodes the user id.
  const serial = `${purpose}-${randomBytes(16).toString("hex")}`;
  const auth = randomBytes(24).toString("base64url");
  const created = await client.query(
    `INSERT INTO wallet_passes
       (user_id, purpose, platform, serial_number, authentication_token,
        google_object_id, google_object_type, update_tag)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id, user_id, purpose, platform, serial_number, authentication_token,
               google_object_id, google_object_type, status, update_tag, event_key`,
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

/** The partial unique index allows one non-voided row per (user, purpose, platform). */
export async function ensurePassRecord(
  userId: number,
  purpose: Purpose,
  platform: Platform,
  opts?: { googleObjectId?: string; googleObjectType?: GoogleObjectType },
): Promise<PassRow> {
  await assertEntitled(userId, purpose);

  return withTransaction(async (client) => {
    // Same lock order as role mutations, so a last-role removal cannot race into a fresh ticket
    // pass.
    await lockEntitledUser(client, userId, purpose);
    const existing = await client.query(
      `SELECT id, user_id, purpose, platform, serial_number, authentication_token,
              google_object_id, google_object_type, status, update_tag, event_key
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
 * Early rows made GenericObjects even for tickets; those are retired so the old external object
 * expires.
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
              google_object_id, google_object_type, status, update_tag, event_key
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
 * Content is rebuilt on every fetch, so bumping the tag is the only state change; the caller
 * must still `enqueueWalletSync`. Voided passes are included because they can still be
 * re-fetched.
 */
export async function bumpAllAppleWalletUpdateTags(db: Queryable = pool): Promise<number[]> {
  // H28, #896: a device cursor is the max tag across its passes, so advance beyond every Apple
  // tag even if the DB clock lags Node's. Numeric casts accept old fractional tags.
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

export async function listActiveWalletPassIds(): Promise<number[]> {
  const { rows } = await pool.query(
    `SELECT id FROM wallet_passes
      WHERE status <> 'voided' AND event_key = current_edition() ORDER BY id`,
  );
  return rows.map((row: { id: number }) => row.id);
}

/**
 * H28: the new tag passes every device cursor and is at least a second newer, so serial polls
 * and `If-Modified-Since` both see it.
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

/** H23, H28 */
export function voidBadgePasses(client: pg.PoolClient, userId: number): Promise<number[]> {
  return voidPasses(client, [userId], "badge");
}

/** The `tickets` row is untouched (plan/07 invariant 7). */
export function voidTicketPasses(client: pg.PoolClient, userId: number): Promise<number[]> {
  return voidPasses(client, [userId], "ticket");
}

export function voidTicketPassesMany(client: pg.PoolClient, userIds: number[]): Promise<number[]> {
  return voidPasses(client, userIds, "ticket");
}
