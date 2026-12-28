import type { Queryable } from "../../db/pool.js";
import { photoUrl } from "../../lib/profile-files.js";
import { ENTERPRISE_HAS_SYNTHETIC } from "../sponsor-access/fixture-scope.js";

/** H50: who sent a notification and what it is about, so the inbox can show a face and a logo. */
export interface InboxContext {
  /** Null when the event itself is speaking, or the person's account is gone (H54). */
  actor: { id: number; name: string; photoUrl: string | null } | null;
  about:
    | { kind: "company"; id: number; name: string; logoUrl: string | null }
    | { kind: "activity"; id: number; type: string | null; logoUrl: string | null }
    | null;
}

interface InboxRow {
  category: string;
  payload: unknown;
}

const NOBODY = { actor: null, about: null } satisfies InboxContext;

const positiveInt = (value: unknown) =>
  Number.isSafeInteger(value) && (value as number) > 0 ? (value as number) : null;

function referencesOf({ category, payload }: InboxRow) {
  const fields = (payload ?? {}) as { actorId?: unknown; challengeId?: unknown; vars?: unknown };
  const vars = (fields.vars ?? {}) as { challengeId?: unknown };
  const schedule = /^schedule:(\d+)$/.exec(category);
  return {
    actorId: positiveInt(fields.actorId),
    challengeId: positiveInt(fields.challengeId) ?? positiveInt(vars.challengeId),
    scheduleId: schedule ? positiveInt(Number(schedule[1])) : null,
  };
}

const VISIBLE_ENTERPRISE = `e.visibility = 'visible' AND NOT ${ENTERPRISE_HAS_SYNTHETIC}`;

async function byId<Row extends { id: number }>(
  db: Queryable,
  ids: (number | null)[],
  sql: string,
): Promise<Map<number, Row>> {
  const wanted = [...new Set(ids.filter((id) => id !== null))];
  if (wanted.length === 0) return new Map();
  const { rows } = await db.query<Row>(sql, [wanted]);
  return new Map(rows.map((row) => [row.id, row]));
}

/** One query per kind of reference on the page, whatever its size. */
export async function withInboxContext<Row extends InboxRow>(
  db: Queryable,
  items: Row[],
): Promise<(Row & InboxContext)[]> {
  const references = items.map(referencesOf);
  const actors = await byId<{ id: number; name: string; photo_key: string | null }>(
    db,
    references.map((reference) => reference.actorId),
    `SELECT id, trim(concat(name, ' ', surname)) AS name, photo_key
       FROM users WHERE id = ANY($1::int[]) AND account_state = 'active'`,
  );
  const companies = await byId<{
    id: number;
    enterprise_id: number;
    name: string;
    logo_url: string | null;
  }>(
    db,
    references.map((reference) => reference.challengeId),
    `SELECT c.id, e.id AS enterprise_id, e.name, e.logo_url
       FROM challenges c JOIN enterprises e ON e.id = c.enterprise_id
      WHERE c.id = ANY($1::int[]) AND ${VISIBLE_ENTERPRISE}`,
  );
  // An activity of several companies belongs to none of them, so it keeps its own symbol.
  const activities = await byId<{ id: number; type: string | null; logo_url: string | null }>(
    db,
    references.map((reference) => reference.scheduleId),
    `SELECT s.id, s.type,
            (SELECT CASE WHEN count(*) = 1 THEN min(e.logo_url) END
               FROM schedule_enterprises se JOIN enterprises e ON e.id = se.enterprise_id
              WHERE se.schedule_id = s.id AND ${VISIBLE_ENTERPRISE}) AS logo_url
       FROM schedule s WHERE s.id = ANY($1::int[])`,
  );

  return items.map((item, index) => {
    const reference = references[index];
    if (!reference) return { ...item, ...NOBODY };
    const actor = actors.get(reference.actorId ?? 0);
    const company = companies.get(reference.challengeId ?? 0);
    const activity = activities.get(reference.scheduleId ?? 0);
    return {
      ...item,
      actor: actor
        ? { id: actor.id, name: actor.name, photoUrl: photoUrl(actor.id, actor.photo_key) }
        : null,
      about: company
        ? {
            kind: "company",
            id: company.enterprise_id,
            name: company.name,
            logoUrl: company.logo_url,
          }
        : activity
          ? {
              kind: "activity",
              id: activity.id,
              type: activity.type,
              logoUrl: activity.logo_url,
            }
          : null,
    };
  });
}
