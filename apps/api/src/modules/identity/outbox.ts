import type { Queryable } from "../../db/pool.js";

/**
 * H1-H5, H9, H10: auth email is never sent inline; the notifications dispatcher delivers the
 * outbox.
 */
export async function enqueueAuthEmail(
  db: Queryable,
  userId: number,
  template: string,
  vars: Record<string, unknown>,
  // `recipient` covers addresses that belong to no user row yet, such as invitations.
  opts: { recipient?: string; language?: string } = {},
): Promise<void> {
  const payload: Record<string, unknown> = { template, vars };
  if (opts.recipient) payload.recipient = opts.recipient;
  if (opts.language) payload.language = opts.language;
  await db.query(
    `INSERT INTO notification_outbox (user_id, category, channel, payload)
     VALUES ($1, 'auth', 'email', $2::jsonb)`,
    [userId, JSON.stringify(payload)],
  );
}
