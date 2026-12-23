import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Queryable } from "../../db/pool.js";
import { liveUserSql } from "../../lib/sql-predicates.js";
import { BadRequestError, ForbiddenError } from "../../runtime/errors.js";

interface Reader {
  id: number;
  email: string;
}

/**
 * #1420: a test only reaches verified accounts that can already see the draft in hackOS, in the
 * campaign's edition. So it neither shows it to anyone new nor mails strangers in the
 * organization's name. Writing counts because every save answers with the whole delivery.
 */
const SELECT_READER = `SELECT u.id, lower(u.email) AS email FROM users u
  WHERE ${liveUserSql("u")} AND u.email_verified AND EXISTS (
    SELECT 1 FROM user_effective_capabilities c
     WHERE c.user_id = u.id AND c.capability = ANY($1::text[]))`;

const READING = [CAPABILITIES.CAMPAIGNS_READ, CAPABILITIES.CAMPAIGNS_WRITE, CAPABILITIES.ADMIN_ALL];

/** Asked again when it leaves: their address or their permissions may have changed since. */
export async function findTestReader(db: Queryable, userId: number): Promise<Reader> {
  const { rows } = await db.query<Reader>(`${SELECT_READER} AND u.id = $2`, [READING, userId]);
  if (!rows[0]) throw new ForbiddenError("The recipient cannot read campaigns now");
  return rows[0];
}

/**
 * All or nothing, with one reason for every refusal: it does not tell whether an address has an
 * account. `refused` has positions of `to` instead of addresses, because an answer is stored for
 * its Idempotency-Key and may hold an address that belongs to nobody here (H54).
 */
export async function findTestReaders(
  db: Queryable,
  actorId: number,
  to: readonly string[],
): Promise<Reader[]> {
  const wanted = to.map((address) => address.toLowerCase());
  const { rows } = await db.query<Reader>(
    `${SELECT_READER} AND lower(u.email) = ANY($2::text[])
       AND u.is_test_account = (SELECT is_test_account FROM users WHERE id = $3)`,
    [READING, wanted, actorId],
  );
  const known = new Set(rows.map(({ email }) => email));
  const refused = wanted.flatMap((address, position) => (known.has(address) ? [] : [position]));
  if (refused.length > 0) {
    throw new BadRequestError("A test only goes to people who can read campaigns", {
      code: ERROR_REASONS.CAMPAIGN_EMAIL_TEST_RECIPIENT_REFUSED,
      refused,
    });
  }
  return rows;
}
