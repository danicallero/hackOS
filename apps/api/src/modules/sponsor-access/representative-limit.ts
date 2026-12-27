import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Queryable } from "../../db/pool.js";
import { ConflictError } from "../../runtime/errors.js";

export interface RepresentativeSeats {
  limit: number | null;
  count: number;
}

/**
 * H43/H46: the organisation's cap on a company's representatives. `lock` takes
 * the enterprise row so concurrent redemptions count seats one at a time.
 */
export async function representativeSeats(
  db: Queryable,
  enterpriseId: number,
  lock = false,
): Promise<RepresentativeSeats> {
  const { rows } = await db.query<{ representative_limit: number | null }>(
    `SELECT representative_limit FROM enterprises WHERE id = $1${lock ? " FOR UPDATE" : ""}`,
    [enterpriseId],
  );
  const { rows: counted } = await db.query<{ count: string }>(
    "SELECT count(user_id) FROM sponsors WHERE enterprise_id = $1",
    [enterpriseId],
  );
  return { limit: rows[0]?.representative_limit ?? null, count: Number(counted[0]?.count ?? 0) };
}

export function atRepresentativeLimit({ limit, count }: RepresentativeSeats): boolean {
  return limit !== null && count >= limit;
}

export function representativeLimitError(enterpriseId: number): ConflictError {
  return new ConflictError("The company reached its representative limit", {
    enterpriseId,
    code: ERROR_REASONS.REPRESENTATIVE_LIMIT_REACHED,
  });
}

/**
 * Only links a representative created are bounded (H43): the organisation's
 * own links and staff additions always seat the person. Someone already
 * representing the company takes no new seat.
 */
export async function assertRepresentativeSeat(
  client: Queryable,
  enterpriseId: number,
  userId: number,
): Promise<void> {
  const seats = await representativeSeats(client, enterpriseId, true);
  if (!atRepresentativeLimit(seats)) return;
  const { rowCount } = await client.query(
    "SELECT 1 FROM sponsors WHERE enterprise_id = $1 AND user_id = $2",
    [enterpriseId, userId],
  );
  if (!rowCount) throw representativeLimitError(enterpriseId);
}
