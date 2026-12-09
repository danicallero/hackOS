import { LEGACY_SCHEDULE_AUDIENCES, ROLE_AUDIENCES_HEADER } from "@hackos/shared/schedule-form";
import type { FastifyRequest } from "fastify";
import { pool } from "../../db/pool.js";
import { BadRequestError } from "../../lib/errors.js";
import { mobileBuildOf } from "../../plugins/client-floor.js";

/**
 * H59: apps already installed know three audiences, read an empty list as
 * staff only and send `participant` for what is now everyone. They are
 * translated here, at the edge; everything stored and served otherwise is role tags.
 */

const SEEDED_ROLE = { sponsor: "Sponsor", mentor: "Mentor" } as const;

type RoleTag = `role:${number}`;

async function seededRoleTags(): Promise<Map<string, RoleTag>> {
  const { rows } = await pool.query<{ id: number; name: string }>(
    `SELECT id, name FROM roles WHERE is_seeded AND deleted_at IS NULL AND name = ANY($1)`,
    [Object.values(SEEDED_ROLE)],
  );
  return new Map(
    Object.entries(SEEDED_ROLE).flatMap(([legacy, name]) =>
      rows.filter((role) => role.name === name).map((role) => [legacy, `role:${role.id}` as const]),
    ),
  );
}

const isLegacy = (tag: string) => (LEGACY_SCHEDULE_AUDIENCES as readonly string[]).includes(tag);

/** What a write stores: `participant` reached everyone, the other two name their seeded role. */
export async function toRoleAudiences(tags: string[]): Promise<RoleTag[]>;
export async function toRoleAudiences(tags: string[] | undefined): Promise<RoleTag[] | undefined>;
export async function toRoleAudiences(tags: string[] | undefined): Promise<RoleTag[] | undefined> {
  if (!tags?.some(isLegacy)) return tags as RoleTag[] | undefined;
  if (tags.includes("participant")) return [];
  const seeded = await seededRoleTags();
  const mapped = tags.map((tag) => {
    if (!isLegacy(tag)) return tag as RoleTag;
    const role = seeded.get(tag);
    // Dropping it would open the item to everyone.
    if (!role) throw new BadRequestError("This audience no longer exists", { audience: tag });
    return role;
  });
  return [...new Set(mapped)];
}

function translate(value: unknown, legacyOf: Map<string, string>): unknown {
  if (Array.isArray(value)) return value.map((entry) => translate(entry, legacyOf));
  if (typeof value !== "object" || value === null) return value;
  const record = value as Record<string, unknown>;
  const copy = { ...record };
  if (Array.isArray(record.audiences)) {
    copy.audiences = record.audiences.length
      ? record.audiences.map((tag: string) => legacyOf.get(tag) ?? tag)
      : ["participant"];
  }
  for (const list of ["items", "activities"]) {
    if (Array.isArray(record[list])) copy[list] = translate(record[list], legacyOf);
  }
  return copy;
}

/** `preSerialization` hook of every route that answers schedule items. */
export async function serveLegacyAudiences(
  req: FastifyRequest,
  _reply: unknown,
  payload: unknown,
): Promise<unknown> {
  if (mobileBuildOf(req) === null || req.headers[ROLE_AUDIENCES_HEADER] !== undefined) {
    return payload;
  }
  const legacyOf = new Map([...(await seededRoleTags())].map(([legacy, role]) => [role, legacy]));
  return translate(payload, legacyOf);
}
