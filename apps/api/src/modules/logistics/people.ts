import { pool } from "../../db/pool.js";
import { fixtureReadFilter } from "../../lib/fixture-subject-scope.js";
import { likeContains, likeTokens, matchesAllTokens } from "../../lib/like.js";
import { type OptionalPage, pageClause, UNPAGED } from "../../lib/pagination.js";

// ── H22/H23: unified person lookup ─────────────────────────────────────────

export type PersonMatch = "ticket" | "badge" | "badge_history" | "profile";

/**
 * User fields a caller may ask the person search to return, mapped to their
 * SQL expression. Whitelist — the schema enum is derived from these keys, so
 * nothing outside this map can ever be selected.
 */
const PERSON_FIELD_SQL = {
  email: "u.email",
  badgeId: "CASE WHEN u.badge_event_key = current_edition() THEN u.badge_id END",
  dni: "u.dni",
  shirtSize: "u.shirt_size",
  notes: "u.notes",
  confirmed: `EXISTS (
    SELECT 1 FROM application_responses ar
     JOIN applications ap ON ap.id = ar.application_id AND ap.event_key = current_edition()
     WHERE ar.user_id = u.id AND ar.status = 'confirmed')`,
} as const;

export type PersonField = keyof typeof PERSON_FIELD_SQL;
export const PERSON_FIELDS = Object.keys(PERSON_FIELD_SQL) as [PersonField, ...PersonField[]];
export const DEFAULT_PERSON_FIELDS: PersonField[] = ["email", "badgeId", "confirmed"];

export interface PersonSearchResult {
  userId: number;
  name: string | null;
  surname: string | null;
  matchedBy: PersonMatch;
  [field: string]: unknown;
}

/**
 * One search box for any logistics station. Every comparison is
 * case-insensitive. `q` is tried, in order, as:
 *   1. an exact ticket token,
 *   2. the CURRENT badge of someone (a rotated-away badge never shadows the
 *      person who holds that id now),
 *   3. a rotated-away badge (matchedBy "badge_history", so callers can tell),
 *   4. a name / surname / "name surname" / "surname name" / email / DNI substring.
 * Exact identifier hits short-circuit the fuzzy search so a scanned QR always
 * resolves to exactly one person. `fields` picks which extra user fields come
 * back (see PERSON_FIELDS). Read-only.
 */
export async function searchPeople(
  q: string,
  fields: PersonField[] = DEFAULT_PERSON_FIELDS,
  actorId?: number,
): Promise<PersonSearchResult[]> {
  // Collapse "Ana   Perez" / "Perez " down to "Ana Perez" so run-on spacing
  // between names or a trailing space still matches the single-space
  // concatenation used below.
  const needle = q.trim().replace(/\s+/g, " ");
  if (!needle) return [];
  const fixtureFilter = await fixtureReadFilter(pool, actorId, "u");

  const ticket = await pool.query(
    `SELECT t.user_id FROM tickets t
      JOIN users u ON u.id = t.user_id
      JOIN user_event_access uea ON uea.user_id = u.id
     WHERE upper(t.token) = upper($1) AND t.event_key = current_edition()
       AND u.account_state = 'active' AND u.anonymized_at IS NULL${fixtureFilter}`,
    [needle],
  );
  if (ticket.rows[0]) {
    return loadResults([ticket.rows[0].user_id as number], "ticket", fields, actorId);
  }

  const badge = await pool.query(
    `SELECT u.id FROM users u
      WHERE upper(u.badge_id) = upper($1) AND u.badge_event_key = current_edition()
        AND u.account_state = 'active' AND u.anonymized_at IS NULL${fixtureFilter}`,
    [needle],
  );
  if (badge.rows[0]) {
    return loadResults([badge.rows[0].id as number], "badge", fields, actorId);
  }

  const history = await pool.query(
    `SELECT u.id FROM users u
      WHERE EXISTS (SELECT 1 FROM badge_id_history h
                     WHERE h.user_id = u.id AND h.event_key = current_edition()
                       AND upper(h.badge_id) = upper($1))
        AND u.account_state = 'active' AND u.anonymized_at IS NULL${fixtureFilter}`,
    [needle],
  );
  if (history.rows.length > 0) {
    return loadResults(
      history.rows.map((r: { id: number }) => r.id),
      "badge_history",
      fields,
      actorId,
    );
  }

  // `unaccent` makes the comparison accent-insensitive while
  // the stored names keep their accents: "ana per" finds "Ana Pérez".
  const like = likeContains(needle);
  const tokens = likeTokens(needle);
  const fuzzy = await pool.query(
    `SELECT u.id FROM users u
      WHERE u.account_state = 'active' AND u.anonymized_at IS NULL
        ${fixtureFilter}
        AND (${matchesAllTokens("concat_ws(' ', u.name, u.surname, u.email)", "$2")}
         OR ${matchesAllTokens("concat_ws(' ', u.surname, u.name)", "$2")}
         OR u.dni ILIKE $1)
      ORDER BY u.surname NULLS LAST, u.name NULLS LAST, u.id
      LIMIT 10`,
    [like, tokens],
  );
  return loadResults(
    fuzzy.rows.map((r: { id: number }) => r.id),
    "profile",
    fields,
    actorId,
  );
}

export interface RosterEntry {
  userId: number;
  name: string | null;
  surname: string | null;
  email: string;
  badgeId: string | null;
  dni: string | null;
  role: string | null;
  eventAccess: boolean;
  confirmed: boolean;
  present: boolean;
}

/**
 * Active roster for a client-side people finder (mirrors the mobile scanner's
 * offline-synced directory, apps/mobile/lib/scanner-db.ts). Without `page` it
 * returns every active person, uncapped, for callers that filter locally; with
 * `page` it returns one page of the (optionally `q`-filtered) roster and the
 * filtered `total`. `role`/`present` reuse the same read models as
 * scanner-sync.ts's snapshot (H8 effective role name; ground-truth last door
 * scan, not an estimate).
 */
export async function listPeople(
  actorId: number | undefined,
  opts: { q?: string; page: OptionalPage } = { page: UNPAGED },
): Promise<{ items: RosterEntry[]; total?: number }> {
  const fixtureFilter = await fixtureReadFilter(pool, actorId, "u");
  const params: unknown[] = [];
  let search = "";
  const needle = opts.q?.trim();
  if (needle) {
    params.push(likeContains(needle), likeTokens(needle));
    search = `
        AND (${matchesAllTokens("concat_ws(' ', u.name, u.surname, u.email)", "$2")}
         OR ${matchesAllTokens("concat_ws(' ', u.surname, u.name)", "$2")}
         OR u.dni ILIKE $1
         OR (u.badge_event_key = current_edition() AND u.badge_id ILIKE $1))`;
  }
  const where = `WHERE u.account_state = 'active' AND u.anonymized_at IS NULL${fixtureFilter}${search}`;
  const countParams = [...params];
  const paging = pageClause(opts.page, params);
  const [{ rows }, totalResult] = await Promise.all([
    pool.query(
      `SELECT u.id, u.name, u.surname, u.email,
            CASE WHEN u.badge_event_key = current_edition() THEN u.badge_id END AS badge_id,
            u.dni, uern.role_name AS role,
            EXISTS (
              SELECT 1 FROM user_event_access uea WHERE uea.user_id = u.id
            ) AS event_access,
            EXISTS (
              SELECT 1 FROM application_responses ar
                JOIN applications ap ON ap.id = ar.application_id AND ap.event_key = current_edition()
               WHERE ar.user_id = u.id AND ar.status = 'confirmed'
            ) AS confirmed,
            last_presence.kind = 'in' AS present
       FROM users u
       LEFT JOIN user_effective_role_name uern ON uern.user_id = u.id
       LEFT JOIN LATERAL (
         SELECT tl.kind FROM time_logs tl
          WHERE tl.user_id = u.id AND tl.scanned_at <= now()
            AND tl.event_key = current_edition()
          ORDER BY tl.scanned_at DESC, tl.id DESC
          LIMIT 1
       ) last_presence ON true
      ${where}
      ORDER BY u.surname NULLS LAST, u.name NULLS LAST, u.id
      ${paging}`,
      params,
    ),
    opts.page.limit === undefined
      ? null
      : pool.query(`SELECT count(*)::int AS total FROM users u ${where}`, countParams),
  ]);
  const items = (
    rows as {
      id: number;
      name: string | null;
      surname: string | null;
      email: string;
      badge_id: string | null;
      dni: string | null;
      role: string | null;
      event_access: boolean;
      confirmed: boolean;
      present: boolean | null;
    }[]
  ).map((r) => ({
    userId: r.id,
    name: r.name,
    surname: r.surname,
    email: r.email,
    badgeId: r.badge_id,
    dni: r.dni,
    role: r.role,
    eventAccess: Boolean(r.event_access),
    confirmed: r.confirmed,
    present: Boolean(r.present),
  }));
  return totalResult ? { items, total: totalResult.rows[0].total as number } : { items };
}

async function loadResults(
  userIds: number[],
  matchedBy: PersonMatch,
  fields: PersonField[],
  actorId?: number,
): Promise<PersonSearchResult[]> {
  if (userIds.length === 0) return [];
  const wanted = [...new Set(fields)];
  const extras = wanted.map((f) => `${PERSON_FIELD_SQL[f]} AS "${f}"`);
  const select = ["u.id", "u.name", "u.surname", ...extras].join(", ");
  const fixtureFilter = await fixtureReadFilter(pool, actorId, "u");
  const { rows } = await pool.query(
    `SELECT ${select}
       FROM users u
      WHERE u.id = ANY($1::int[])
        AND u.account_state = 'active'
        AND u.anonymized_at IS NULL${fixtureFilter}
      ORDER BY array_position($1::int[], u.id)`,
    [userIds],
  );
  return rows.map((r: Record<string, unknown>) => {
    const result: PersonSearchResult = {
      userId: r.id as number,
      name: (r.name ?? null) as string | null,
      surname: (r.surname ?? null) as string | null,
      matchedBy,
    };
    for (const f of wanted) result[f] = r[f] ?? null;
    return result;
  });
}
