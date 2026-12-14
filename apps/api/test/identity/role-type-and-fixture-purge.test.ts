import { describe, expect, it } from "vitest";
import { createRole, createUser, useTestApp } from "../helpers.js";

/** H8, H59: attendee type lookup. H54: synthetic fixture accounts are purged, real ones never. */

const getApp = useTestApp();

describe("mentorOrParticipantType", () => {
  it("names the seeded mentor or participant role and nothing else", async () => {
    await getApp();
    const { pool, withTransaction } = await import("../../src/db/pool.js");
    const { mentorOrParticipantType } = await import("../../src/modules/identity/role.js");
    const give = async (userId: number, roleId: number) => {
      await pool.query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)`, [
        userId,
        roleId,
      ]);
    };
    const named = async (name: string) => {
      const existing = await pool.query(
        `SELECT id FROM roles WHERE name = $1 AND deleted_at IS NULL LIMIT 1`,
        [name],
      );
      return existing.rows[0]?.id ?? createRole([], { name, isSeeded: true });
    };
    const mentorRole = await named("Mentor");
    const participantRole = await named("Participant");
    const mentor = await createUser();
    const participant = await createUser();
    const other = await createUser();
    const bare = await createUser();
    const pending = await createUser();
    const anonymized = await createUser();
    await give(mentor, mentorRole);
    await give(participant, participantRole);
    await give(other, await createRole([], { name: "Volunteer" }));
    await give(pending, participantRole);
    await give(anonymized, participantRole);
    await pool.query(`UPDATE users SET account_state = 'removal_pending' WHERE id = $1`, [pending]);
    await pool.query(`UPDATE users SET anonymized_at = now() WHERE id = $1`, [anonymized]);

    const typeOf = (userId: number) =>
      withTransaction((client) => mentorOrParticipantType(client, userId));
    expect(await typeOf(mentor)).toBe("mentor");
    expect(await typeOf(participant)).toBe("participant");
    expect(await typeOf(other)).toBeNull();
    expect(await typeOf(bare)).toBeNull();
    expect(await typeOf(pending)).toBeNull();
    expect(await typeOf(anonymized)).toBeNull();
    expect(await typeOf(987654321)).toBeNull();
  });
});

describe("purgeReviewFixtureAccount", () => {
  it("removes a synthetic account and refuses a real one", async () => {
    await getApp();
    const { pool, withTransaction } = await import("../../src/db/pool.js");
    const { purgeReviewFixtureAccount } = await import("../../src/modules/identity/removal.js");
    const synthetic = await createUser();
    const real = await createUser();
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [synthetic]);

    await expect(
      withTransaction((client) => purgeReviewFixtureAccount(client, real)),
    ).rejects.toMatchObject({ details: { code: "review_fixture_required" } });
    expect((await pool.query(`SELECT 1 FROM users WHERE id = $1`, [real])).rowCount).toBe(1);

    await withTransaction((client) => purgeReviewFixtureAccount(client, synthetic));
    expect((await pool.query(`SELECT 1 FROM users WHERE id = $1`, [synthetic])).rowCount).toBe(0);
  });
});
