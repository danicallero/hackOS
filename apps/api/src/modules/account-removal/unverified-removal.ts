import { randomBytes } from "node:crypto";
import { config } from "../../config.js";
import { pool, type Queryable } from "../../db/pool.js";
import { consumeRateLimit } from "../../lib/rate-limit.js";
import { BadRequestError, ConflictError, TooManyRequestsError } from "../../runtime/errors.js";
import { runAccountRemoval } from "./removal.js";

/**
 * H1, H54: the link only identifies the account; the current password is still required if one
 * exists. It replaces the PIN, which would prove nothing at an unverified address. It stops
 * working once verified.
 */

const TOKEN_TTL_DAYS = 30;
const PASSWORD_ATTEMPTS = { windowSeconds: 3600, max: 10 };

export function webUrl(path: string): string {
  let base = config.WEB_URL;
  while (base.endsWith("/")) base = base.slice(0, -1);
  return `${base}${path}`;
}

export async function issueUnverifiedRemovalLinks(
  db: Queryable,
  users: readonly { id: number; email: string }[],
): Promise<string[]> {
  if (!users.length) return [];
  const tokens = users.map(() => randomBytes(32).toString("base64url"));
  await db.query(
    `INSERT INTO email_verification_tokens (token, type, email, user_id, expires_at)
     SELECT token, 'unverified_account_removal', email, user_id, now() + make_interval(days => $4)
       FROM unnest($1::text[], $2::text[], $3::int[]) AS t(token, email, user_id)`,
    [tokens, users.map((user) => user.email), users.map((user) => user.id), TOKEN_TTL_DAYS],
  );
  return tokens.map((token) => webUrl(`/delete-account?token=${token}`));
}

interface RemovalTarget {
  userId: number;
  email: string;
  passwordRequired: boolean;
}

function invalidLink(): BadRequestError {
  return new BadRequestError("This link is invalid or has expired.", {
    code: "removal_link_invalid",
  });
}

async function resolveTarget(token: string): Promise<RemovalTarget> {
  const { rows } = await pool.query<{
    user_id: number;
    email: string;
    email_verified: boolean;
    password_required: boolean;
  }>(
    `SELECT u.id AS user_id, u.email, u.email_verified,
            EXISTS (SELECT 1 FROM accounts a
                     WHERE a.user_id = u.id AND a.provider_id = 'credential'
                       AND a.password IS NOT NULL) AS password_required
       FROM email_verification_tokens t
       JOIN users u ON u.id = t.user_id
      WHERE t.token = $1
        AND t.type = 'unverified_account_removal'
        AND t.used_at IS NULL
        AND t.expires_at > now()
        AND u.account_state = 'active'
        AND u.anonymized_at IS NULL`,
    [token],
  );
  const row = rows[0];
  if (!row) throw invalidLink();
  if (row.email_verified) {
    throw new ConflictError("This account's email is already verified.", {
      code: "account_already_verified",
    });
  }
  return { userId: row.user_id, email: row.email, passwordRequired: row.password_required };
}

export async function describeUnverifiedRemoval(
  token: string,
): Promise<{ email: string; passwordRequired: boolean }> {
  const { email, passwordRequired } = await resolveTarget(token);
  return { email, passwordRequired };
}

export async function removeUnverifiedAccount(token: string, password?: string): Promise<void> {
  const target = await resolveTarget(token);
  const limit = await consumeRateLimit(
    "unverified-removal",
    String(target.userId),
    PASSWORD_ATTEMPTS,
  );
  if (!limit.allowed) {
    throw new TooManyRequestsError("Too many attempts — try again later.", limit.retryAfterSeconds);
  }
  // Rechecked under the user-row lock so a concurrent verification cannot skip the PIN.
  const result = await runAccountRemoval({
    targetId: target.userId,
    actorId: target.userId,
    source: "self_service",
    requestedAction: "delete",
    reauthenticationPassword: password,
    allowPasswordlessReauthentication: true,
  });
  if (result.status !== "completed") {
    throw new ConflictError("The account could not be deleted yet — try again later.");
  }
}
