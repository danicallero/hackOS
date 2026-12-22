import { CAPABILITIES } from "@hackos/shared/capabilities";
import type {
  LiveActivityConfigKind,
  MyLiveActivityPreferences,
} from "@hackos/shared/live-activities";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { NotFoundError } from "../../runtime/errors.js";
import { LIVE_ACTIVITY_REQUIRED_CAPABILITY } from "./settings.js";

/**
 * #966: stored as opt-outs, plus the user's kind order only when customized (R018), so no order
 * keeps following organizer changes.
 */

/** 0 = highest. */
export function userKindRank(
  kind: LiveActivityConfigKind,
  organizerRank: number,
  order: readonly LiveActivityConfigKind[] | null,
): number {
  const position = order?.indexOf(kind) ?? -1;
  return position >= 0 ? position : 100 + organizerRank;
}

function inUserOrder(
  kinds: LiveActivityConfigKind[],
  order: readonly LiveActivityConfigKind[] | null,
): LiveActivityConfigKind[] {
  const rank = (kind: LiveActivityConfigKind) => userKindRank(kind, kinds.indexOf(kind), order);
  return [...kinds].sort((a, b) => rank(a) - rank(b));
}

async function readKindOrder(
  userId: number,
  db: Queryable,
): Promise<LiveActivityConfigKind[] | null> {
  const { rows } = await db.query<{ kinds: LiveActivityConfigKind[] }>(
    `SELECT kinds FROM live_activity_kind_orders WHERE user_id = $1`,
    [userId],
  );
  return rows[0]?.kinds ?? null;
}

/** Data gates are not applied: the choice holds before the moment arrives. */
async function availableKinds(userId: number, db: Queryable): Promise<LiveActivityConfigKind[]> {
  const { rows } = await db.query<{
    kind: LiveActivityConfigKind;
    capabilities: string[] | null;
    event_access: boolean;
  }>(
    `SELECT ks.kind,
            (SELECT array_agg(uec.capability) FROM user_effective_capabilities uec
              WHERE uec.user_id = $1) AS capabilities,
            EXISTS (SELECT 1 FROM user_event_access uea WHERE uea.user_id = $1) AS event_access
       FROM live_activity_kind_settings ks
      WHERE ks.enabled
        AND EXISTS (SELECT 1 FROM user_roles ur
                      JOIN roles r ON r.id = ur.role_id AND r.deleted_at IS NULL
                      JOIN live_activity_kind_roles kr ON kr.role_id = r.id
                     WHERE ur.user_id = $1 AND kr.kind = ks.kind
                       AND (ur.event_key IS NULL OR ur.event_key = current_edition()))
      ORDER BY ks.priority, ks.kind`,
    [userId],
  );
  return rows
    .filter((row) => {
      const held = new Set(row.capabilities ?? []);
      const required = LIVE_ACTIVITY_REQUIRED_CAPABILITY[row.kind];
      if (required && !held.has(required) && !held.has(CAPABILITIES.ADMIN_ALL)) return false;
      return row.kind !== "deadline" || row.event_access;
    })
    .map((row) => row.kind);
}

export async function readLiveActivityPreferences(
  userId: number,
  db: Queryable = pool,
): Promise<MyLiveActivityPreferences> {
  const kinds = await availableKinds(userId, db);
  const order = await readKindOrder(userId, db);
  const { rows } = await db.query<{ kind: LiveActivityConfigKind }>(
    `SELECT kind FROM live_activity_kind_opt_outs WHERE user_id = $1`,
    [userId],
  );
  const off = new Set(rows.map((row) => row.kind));
  return {
    kinds: inUserOrder(kinds, order).map((kind) => ({ kind, enabled: !off.has(kind) })),
    customOrder: order !== null,
  };
}

export interface LiveActivityPreferenceChanges {
  kinds?: { kind: LiveActivityConfigKind; enabled: boolean }[];
  /** `null` resets to the organizer order. */
  order?: LiveActivityConfigKind[] | null;
}

/**
 * A kind the user is not entitled to is stored too and applies if the entitlement returns. An
 * order matching the organizer's is stored as none. The user row lock serializes saves.
 */
export async function saveLiveActivityPreferences(
  userId: number,
  { kinds: changes = [], order }: LiveActivityPreferenceChanges,
): Promise<MyLiveActivityPreferences> {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id FROM users
        WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
        FOR UPDATE`,
      [userId],
    );
    if (!rows[0]) throw new NotFoundError("User not found");
    const off = changes.filter((c) => !c.enabled).map((c) => c.kind);
    const on = changes.filter((c) => c.enabled).map((c) => c.kind);
    if (off.length > 0) {
      await client.query(
        `INSERT INTO live_activity_kind_opt_outs (user_id, kind)
         SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`,
        [userId, off],
      );
    }
    if (on.length > 0) {
      await client.query(
        `DELETE FROM live_activity_kind_opt_outs WHERE user_id = $1 AND kind = ANY($2::text[])`,
        [userId, on],
      );
    }
    if (order !== undefined) {
      const available = await availableKinds(userId, client);
      const kept = [...new Set(order ?? [])].filter((kind) => available.includes(kind));
      const isDefault = inUserOrder(available, kept).every((kind, i) => kind === available[i]);
      if (isDefault) {
        await client.query(`DELETE FROM live_activity_kind_orders WHERE user_id = $1`, [userId]);
      } else {
        await client.query(
          `INSERT INTO live_activity_kind_orders (user_id, kinds) VALUES ($1, $2::text[])
           ON CONFLICT (user_id) DO UPDATE SET kinds = EXCLUDED.kinds`,
          [userId, kept],
        );
      }
    }
    return readLiveActivityPreferences(userId, client);
  });
}
