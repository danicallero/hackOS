import type { Queryable } from "../../db/pool.js";

/** Nulled on account removal so it is not an identity bridge. */
export async function recordReviewFixtureAuthentication(
  db: Queryable,
  email: string,
  ip: string | null,
): Promise<void> {
  await db.query(
    `UPDATE review_fixture_accounts AS fixture
        SET last_authenticated_at = clock_timestamp(),
            last_authenticated_ip = $2,
            updated_at = clock_timestamp()
       FROM users AS user_account
      WHERE fixture.user_id = user_account.id
        AND user_account.is_test_account = true
        AND lower(user_account.email) = lower($1)`,
    [email, ip],
  );
}

export async function clearReviewFixtureAuthentication(
  db: Queryable,
  userId: number,
): Promise<void> {
  await db.query(
    `UPDATE review_fixture_accounts
        SET user_id = NULL,
            last_authenticated_at = NULL,
            last_authenticated_ip = NULL
      WHERE user_id = $1`,
    [userId],
  );
}
