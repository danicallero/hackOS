import { randomBytes } from "node:crypto";
import type pg from "pg";
import { pool } from "../../db/pool.js";
import { UnauthorizedError } from "../../lib/errors.js";
import { hasEventAccess } from "../identity/role.js";
import { lockRoleGraph } from "../identity/role-authority.js";
import type { Purpose } from "./wallet-passes.js";

/**
 * H15, H28, #369: the confirmation email is not a session, so this token grants only "build the
 * <purpose> pass of user X". Multi-use on purpose: both wallets and retries.
 */

export const WALLET_ACCESS_TTL_MINUTES = 60;

export interface WalletAccessGrant {
  token: string;
  expiresAt: Date;
}

/** Uses the caller's client so it commits with the confirm that justified it. */
export async function issueWalletAccessToken(
  client: pg.PoolClient,
  userId: number,
  purpose: Purpose,
): Promise<WalletAccessGrant> {
  await lockRoleGraph(client);
  // H54: serialize with account removal so a pending account cannot mint a Wallet link after
  // revocation.
  const active = await client.query(
    `SELECT 1 FROM users
      WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
      FOR SHARE`,
    [userId],
  );
  if (!active.rows[0]) throw new UnauthorizedError("Account is closed or being removed");
  if (!(await hasEventAccess(client, userId))) {
    throw new UnauthorizedError("This user has no role granting event access");
  }
  const token = randomBytes(32).toString("base64url");
  const { rows } = await client.query(
    `INSERT INTO wallet_access_tokens (token, user_id, purpose, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(mins => $4))
     RETURNING expires_at`,
    [token, userId, purpose, WALLET_ACCESS_TTL_MINUTES],
  );
  // H53: audited as part of the confirmation that minted it.
  return { token, expiresAt: rows[0].expires_at as Date };
}

/** A ticket token can never fetch a badge pass. */
export async function resolveWalletAccessToken(
  token: string,
  purpose: Purpose,
): Promise<{ userId: number }> {
  const { rows } = await pool.query(
    `SELECT wat.user_id FROM wallet_access_tokens wat
       JOIN users u ON u.id = wat.user_id
      WHERE wat.token = $1 AND wat.purpose = $2 AND wat.expires_at > now()
        AND u.account_state = 'active' AND u.anonymized_at IS NULL`,
    [token, purpose],
  );
  if (!rows[0]) throw new UnauthorizedError("Wallet link is invalid or has expired");
  if (!(await hasEventAccess(pool, rows[0].user_id as number))) {
    throw new UnauthorizedError("Wallet link is invalid or has expired");
  }
  return { userId: rows[0].user_id as number };
}

export async function purgeExpiredWalletAccessTokens(): Promise<number> {
  const { rowCount } = await pool.query(
    `DELETE FROM wallet_access_tokens WHERE expires_at < now() - interval '1 day'`,
  );
  return rowCount ?? 0;
}
