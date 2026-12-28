import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { PROMOTIONAL_CATEGORY } from "@hackos/shared/notification-channels";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { liveUserSql } from "../../lib/sql-predicates.js";
import { broadcast } from "../../lib/sse.js";

/**
 * H51, #1420: promotional email is off until the person turns it on, at sign-up or in their
 * settings. The privacy policy says optional communications are asked for separately, so a missing
 * row is not consent.
 */

type DecisionOrigin = "settings" | "sign_up" | "email_link" | "one_click" | "complaint";
type WithdrawalOrigin = Exclude<DecisionOrigin, "settings" | "sign_up">;

const UNDO_MINUTES = 60;

async function lockActiveUser(db: Queryable, userId: number): Promise<boolean> {
  const { rows } = await db.query(
    `SELECT u.id FROM users u WHERE u.id = $1 AND ${liveUserSql()} FOR UPDATE`,
    [userId],
  );
  return rows.length > 0;
}

async function currentChoice(db: Queryable, userId: number): Promise<boolean | null> {
  const { rows } = await db.query<{ enabled: boolean }>(
    `SELECT enabled FROM notification_preferences
      WHERE user_id = $1 AND category = $2 AND channel = 'email'`,
    [userId, PROMOTIONAL_CATEGORY],
  );
  return rows[0]?.enabled ?? null;
}

async function auditChoice(
  db: Queryable,
  userId: number,
  before: boolean | null,
  after: boolean,
  via: DecisionOrigin,
): Promise<void> {
  const isReported = via === "complaint";
  await audit(db, {
    actorId: isReported ? null : userId,
    entityType: "user",
    entityId: userId,
    action: after ? "promotional_mail.allowed" : "promotional_mail.stopped",
    ...(via === "settings" || via === "sign_up" ? {} : { source: "email_link" }),
    // The mail service tells it, from its own address.
    ...(isReported && { source: "system", ip: null, userAgent: null }),
    before: { promotionalMail: before },
    after: { promotionalMail: after, method: via },
    changedFields: ["promotionalMail"],
  });
}

/** After the commit: the same event a change in the settings sends. */
export async function announcePromotionalChoice(userId: number, changed: boolean): Promise<void> {
  if (!changed) return;
  await broadcast(
    `${SSE_TOPICS.USER_PREFIX}${userId}`,
    EVENTS.USER_NOTIFICATION_PREFERENCES_CHANGED,
    {},
  );
}

/** The caller holds the user's row lock. Repeating a choice keeps its first date and origin. */
async function recordChoice(
  db: Queryable,
  userId: number,
  enabled: boolean,
  via: DecisionOrigin,
): Promise<boolean> {
  const before = await currentChoice(db, userId);
  if (before === enabled) return false;
  await db.query(
    `INSERT INTO notification_preferences AS p
       (user_id, category, channel, enabled, decided_at, decided_via, consented_at)
     VALUES ($1, $2, 'email', $3, now(), $4, CASE WHEN $3 THEN now() END)
     ON CONFLICT (user_id, category, channel) DO UPDATE SET
       enabled = EXCLUDED.enabled,
       decided_at = EXCLUDED.decided_at,
       decided_via = EXCLUDED.decided_via,
       consented_at = COALESCE(EXCLUDED.consented_at, p.consented_at)`,
    [userId, PROMOTIONAL_CATEGORY, enabled, via],
  );
  await auditChoice(db, userId, before, enabled, via);
  return true;
}

export async function choosePromotionalMail(
  db: Queryable,
  userId: number,
  enabled: boolean,
): Promise<void> {
  await recordChoice(db, userId, enabled, "settings");
}

/** H1: another sign-up with the address, without asking for promotional email. */
export async function dropPromotionalMailOfSignUp(email: string): Promise<void> {
  await pool.query(
    `UPDATE users SET promotional_mail_asked_at = NULL
      WHERE email = lower($1) AND NOT email_verified AND promotional_mail_asked_at IS NOT NULL`,
    [email],
  );
}

/**
 * H1: whoever verifies the address owns it, so what the sign-up asked for becomes their consent. A
 * choice made in the settings in between stands.
 */
export async function confirmPromotionalMailOfSignUp(userId: number): Promise<void> {
  await withTransaction(async (client) => {
    if (!(await lockActiveUser(client, userId))) return;
    const { rowCount } = await client.query(
      `UPDATE users SET promotional_mail_asked_at = NULL
        WHERE id = $1 AND email_verified AND promotional_mail_asked_at IS NOT NULL`,
      [userId],
    );
    if (rowCount && (await currentChoice(client, userId)) === null) {
      await recordChoice(client, userId, true, "sign_up");
    }
  });
}

/** Also records the refusal of someone who never chose. False when nothing changed. */
export async function stopPromotionalMail(
  db: Queryable,
  userId: number,
  via: WithdrawalOrigin,
): Promise<boolean> {
  if (!(await lockActiveUser(db, userId))) return false;
  if (await recordChoice(db, userId, false, via)) return true;
  if (via === "complaint") await sealStop(db, userId);
  return false;
}

/** The person had already stopped it. After their complaint, a link must not bring it back. */
async function sealStop(db: Queryable, userId: number): Promise<void> {
  const { rowCount } = await db.query(
    `UPDATE notification_preferences SET decided_via = 'complaint'
      WHERE user_id = $1 AND category = $2 AND channel = 'email'
        AND NOT enabled AND decided_via IS DISTINCT FROM 'complaint'`,
    [userId, PROMOTIONAL_CATEGORY],
  );
  if (rowCount) await auditChoice(db, userId, false, false, "complaint");
}

/**
 * Restores consent the person gave and a link has just withdrawn. The link can be
 * forwarded, so it never grants consent by itself. False when there is nothing to restore.
 */
export async function undoPromotionalStop(db: Queryable, userId: number): Promise<boolean> {
  if (!(await lockActiveUser(db, userId))) return false;
  const { rowCount } = await db.query(
    `UPDATE notification_preferences
        SET enabled = true, decided_at = now(), decided_via = 'email_link'
      WHERE user_id = $1 AND category = $2 AND channel = 'email'
        AND NOT enabled
        AND consented_at IS NOT NULL
        AND decided_via IN ('email_link', 'one_click')
        AND decided_at > now() - make_interval(mins => $3)`,
    [userId, PROMOTIONAL_CATEGORY, UNDO_MINUTES],
  );
  if (!rowCount) return false;
  await auditChoice(db, userId, false, true, "email_link");
  return true;
}

/**
 * H51, #1420: the address refuses mail for good, so no promotional email goes to it again, whatever
 * account has it. It ends when the account changes to another address (a trigger of migration 1059).
 * The consent does not change, and neither does any other email.
 */
export async function stopMailToAddress(db: Queryable, address: string): Promise<void> {
  const { rows: people } = await db.query<{ id: number }>(
    `SELECT id FROM users WHERE lower(btrim(email)) = lower(btrim($1)) ORDER BY id FOR UPDATE`,
    [address],
  );
  const { rows: stopped } = await db.query<{ user_id: number }>(
    `UPDATE notification_preferences SET address_failed_at = now()
      WHERE user_id = ANY($1::int[]) AND category = $2 AND address_failed_at IS NULL
      RETURNING user_id`,
    [people.map(({ id }) => id), PROMOTIONAL_CATEGORY],
  );
  for (const { user_id: userId } of stopped) {
    await audit(db, {
      ...{ actorId: null, source: "system", ip: null, userAgent: null },
      entityType: "user",
      entityId: userId,
      action: "promotional_mail.address_failed",
    });
  }
}

/** Inside a query over `users`; the alias is code, never user input. */
export const promotionalAddressFailedSql = (alias = "u"): string =>
  `EXISTS (SELECT 1 FROM notification_preferences failed
    WHERE failed.user_id = ${alias}.id AND failed.category = '${PROMOTIONAL_CATEGORY}'
      AND failed.address_failed_at IS NOT NULL)`;

/** Inside a query over `users`; the alias is code, never user input. */
export const promotionalConsentSql = (alias = "u"): string =>
  `EXISTS (SELECT 1 FROM notification_preferences consent
    WHERE consent.user_id = ${alias}.id AND consent.category = '${PROMOTIONAL_CATEGORY}'
      AND consent.channel = 'email' AND consent.enabled)`;

/**
 * Who of `userIds` can get promotional email now: an active account with a verified address that
 * takes mail and consent on record. Campaigns call it when they freeze their recipients and again
 * before each send.
 */
export async function promotionalMailRecipients(
  db: Queryable,
  userIds: number[],
): Promise<Set<number>> {
  const { rows } = await db.query<{ id: number }>(
    `SELECT u.id
       FROM users u
      WHERE u.id = ANY($1::int[])
        AND ${liveUserSql()}
        AND u.email_verified
        AND NOT ${promotionalAddressFailedSql()}
        AND ${promotionalConsentSql()}`,
    [userIds],
  );
  return new Set(rows.map((row) => row.id));
}
