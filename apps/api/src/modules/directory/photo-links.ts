import { CAPABILITIES } from "@hackos/shared/capabilities";
import { pool } from "../../db/pool.js";
import {
  type AuthorizationContext,
  userHasAnyCapability,
  userHasCapability,
} from "../../lib/capabilities.js";
import { fixtureReadFilter } from "../../lib/fixture-subject-scope.js";
import { photoUrl } from "../../lib/profile-files.js";
import { SCANNER_ROSTER_CAPABILITIES } from "../access/scanner-roster.js";
import { usersWithPhotoOnPublicSurface } from "./service.js";

export async function isPhotoStaffReader(context: AuthorizationContext): Promise<boolean> {
  return (
    (await userHasCapability(context, CAPABILITIES.USERS_READ)) ||
    (await userHasAnyCapability(context, SCANNER_ROSTER_CAPABILITIES))
  );
}

/**
 * #934: omits photos GET /api/users/:id/photo would refuse this reader, because a link alone
 * reveals that a private photo exists.
 */
export async function readablePhotoUrls(
  context: AuthorizationContext,
  userIds: number[],
): Promise<Map<number, string>> {
  const readerId = context.userId;
  if (readerId == null || userIds.length === 0) return new Map();
  const staff = await isPhotoStaffReader(context);
  const readable = staff
    ? userIds
    : [
        ...(await usersWithPhotoOnPublicSurface(pool, userIds)),
        ...userIds.filter((id) => id === readerId),
      ];
  const scope = staff ? await fixtureReadFilter(pool, readerId, "u") : "";
  const { rows } = await pool.query<{ id: number; photo_key: string }>(
    `SELECT u.id, u.photo_key FROM users u
      WHERE u.id = ANY($1::int[]) AND u.photo_key IS NOT NULL AND u.anonymized_at IS NULL${scope}`,
    [readable],
  );
  return new Map(rows.map((row) => [row.id, photoUrl(row.id, row.photo_key) as string]));
}

export async function withPhotoUrls<T extends { userId: number }>(
  context: AuthorizationContext,
  people: T[],
): Promise<(T & { photoUrl: string | null })[]> {
  const urls = await readablePhotoUrls(
    context,
    people.map((person) => person.userId),
  );
  return people.map((person) => ({ ...person, photoUrl: urls.get(person.userId) ?? null }));
}
