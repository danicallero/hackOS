import { isDeepStrictEqual } from "node:util";
import type pg from "pg";
import { minimizeAuditSnapshot } from "../../lib/audit-payload.js";

const BATCH_SIZE = 1000;

/** What a person does about their own place, with nobody else named in the entry as its subject. */
const OWN_ACTIONS = [
  "invite:accept",
  "user_invite_link:accept",
  "project:invite_response",
  "project:leave",
];

const PERSON_KEY =
  /(?:user|actor|author|judge|staff|person|people|member|director|helper|requester|speaker|target|editor|owner)s?_?(?:ids?)?$|(?:_by|By)$/i;
const NAME_PARTICLES: ReadonlySet<string> = new Set(["das", "del", "dos", "las", "los", "van"]);

const words = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u);

export interface RemovedPerson {
  id: number;
  name: string | null;
  surname: string | null;
  /** Emails and DNI. */
  identifiers: readonly string[];
}

/** Whether a stored content can tell who the person was. A doubt counts as a yes. */
function mentions(person: RemovedPerson, content: unknown): boolean {
  const names = new Set(
    words(`${person.name ?? ""} ${person.surname ?? ""}`).filter(
      (word) => word.length > 2 && !NAME_PARTICLES.has(word),
    ),
  );
  const identifiers = person.identifiers.map((value) => value.toLowerCase());
  const visit = (value: unknown, key: string): boolean => {
    if (Array.isArray(value)) return value.some((item) => visit(item, key));
    if (value !== null && typeof value === "object")
      return Object.entries(value).some(([field, item]) => visit(item, field));
    if (PERSON_KEY.test(key) && String(value) === String(person.id)) return true;
    if (typeof value !== "string") return false;
    const text = value.toLowerCase();
    return (
      identifiers.some((identifier) => text.includes(identifier)) ||
      words(value).some((word) => names.has(word))
    );
  };
  return visit(content, "");
}

function withoutPerson(person: RemovedPerson, content: unknown, entityType: string): unknown {
  // Entries of earlier releases were stored before private values were hidden.
  const minimized = minimizeAuditSnapshot(content, entityType);
  return minimized == null || mentions(person, minimized) ? null : minimized;
}

interface TraceRow {
  id: number;
  entity_type: string;
  before: unknown;
  after: unknown;
}

/**
 * H53, H54: what the person did to others stays in the log, by nobody. Entries about them, and any
 * other this leaves with their id, are deleted afterwards by the scrub. Needs `hackos.audit_erasure`.
 */
export async function detachFromAuditLog(
  client: pg.PoolClient,
  person: RemovedPerson,
): Promise<void> {
  let lastId = 0;
  for (;;) {
    const { rows } = await client.query<TraceRow>(
      `SELECT id, entity_type, before, after FROM audit_log
        WHERE id > $2 AND (actor_id = $1 OR initiated_by = $1)
          AND subject_user_id IS DISTINCT FROM $1
          AND entity_type || ':' || action <> ALL($3::text[])
        ORDER BY id LIMIT $4`,
      [person.id, lastId, OWN_ACTIONS, BATCH_SIZE],
    );
    const last = rows.at(-1);
    if (!last) return;
    lastId = last.id;

    // First: the database refuses to write an entry whose author is leaving.
    // The reason is free text of the person, and the request leads to what else they did in it.
    await client.query(
      `UPDATE audit_log
          SET actor_id = NULLIF(actor_id, $1), initiated_by = NULLIF(initiated_by, $1),
              reason = NULL, request_id = NULL, ip = NULL, user_agent = NULL
        WHERE id = ANY($2::int[])`,
      [person.id, rows.map((row) => row.id)],
    );

    const cleaned = rows
      .map((row) => ({
        id: row.id,
        before: withoutPerson(person, row.before, row.entity_type),
        after: withoutPerson(person, row.after, row.entity_type),
        row,
      }))
      .filter(
        ({ row, before, after }) =>
          !isDeepStrictEqual(before, row.before) || !isDeepStrictEqual(after, row.after),
      );
    if (cleaned.length > 0) {
      await client.query(
        `UPDATE audit_log SET before = clean.before, after = clean.after
           FROM jsonb_to_recordset($1::jsonb) AS clean(id int, before jsonb, after jsonb)
          WHERE audit_log.id = clean.id`,
        [JSON.stringify(cleaned.map(({ id, before, after }) => ({ id, before, after })))],
      );
    }
  }
}
