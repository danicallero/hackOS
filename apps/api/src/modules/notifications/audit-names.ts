import {
  type AuditAbout,
  type AuditFacts,
  type AuditRef,
  auditAbout,
  auditData,
  auditEntityTypesOf,
  auditOwnSlot,
  auditRefs,
  isPrivateValue,
} from "@hackos/shared/audit-about";
import type { AuditRefKind } from "@hackos/shared/audit-fields";
import { type AuditName, type AuditNames, auditRefKey } from "@hackos/shared/audit-sentence";
import type { Queryable } from "../../db/pool.js";
import { matchesAllTokens } from "../../lib/like.js";

/** H53: ids become names when an entry is read, so entries of any age are readable. */

interface NameSource {
  table: string;
  name: string;
  /** A column whose ids are text. */
  id?: string;
  /** True when the row survives its deletion. */
  gone?: string;
  /** True when its name is not for everybody who reads the log. */
  hidden?: string;
}

/** The questions of the project form, each as its latest version words it. */
const PROJECT_QUESTIONS = `(SELECT DISTINCT ON (field->>'key') field->>'key' AS key,
      field->'label'->>'es' AS name
    FROM project_form_versions version CROSS JOIN LATERAL jsonb_array_elements(version.template) field
   ORDER BY field->>'key', version.id DESC)`;

/** A list of answers is known by the question it belongs to. */
const ANSWER_LISTS = `(SELECT library.id::text AS key, field->'label'->>'es' AS name
    FROM form_libraries library
    LEFT JOIN applications application ON application.id = library.application_id
    CROSS JOIN LATERAL jsonb_array_elements(COALESCE(application.template,
      (SELECT template FROM project_form_versions ORDER BY id DESC LIMIT 1))) field
   WHERE field->>'key' = library.field_key)`;

const SOURCES: Record<AuditRefKind, NameSource> = {
  // An account being removed is already nobody's name.
  user: {
    table: "users",
    name: "NULLIF(btrim(concat_ws(' ', x.name, x.surname)), '')",
    gone: "x.account_state <> 'active'",
  },
  role: { table: "roles", name: "x.name", gone: "x.deleted_at IS NOT NULL" },
  room: { table: "rooms", name: "x.name" },
  queue: {
    table: "queue_groups",
    name: `COALESCE(NULLIF(x.display_name, ''), (SELECT string_agg(c.title, ', ' ORDER BY c.id)
      FROM queue_group_challenges g JOIN challenges c ON c.id = g.challenge_id
     WHERE g.queue_group_id = x.id))`,
  },
  challenge: { table: "challenges", name: "x.title" },
  project: { table: "repos", name: "x.name" },
  company: { table: "enterprises", name: "x.name" },
  application: { table: "applications", name: "x.name" },
  edition: { table: "editions", name: "x.name", id: "event_key" },
  activity: { table: "activities", name: "x.name" },
  schedule: { table: "schedule", name: "x.title" },
  topic: { table: "help_topics", name: "x.name" },
  intolerance: { table: "food_intolerances", name: "x.label->>'es'" },
  university: { table: "universities", name: "x.name" },
  degree: { table: "university_degrees", name: "x.name" },
  certificateType: { table: "certificate_types", name: "x.name_i18n->>'es'" },
  // H50: the title of a notice for some people is as private as its text.
  announcement: {
    table: "announcements",
    name: "x.title",
    hidden: `cardinality(x.role_ids) > 0 OR cardinality(x.intolerance_ids) > 0
      OR EXISTS (SELECT 1 FROM announcement_recipients r WHERE r.announcement_id = x.id)`,
  },
  talk: { table: "sponsor_activities", name: "x.title" },
  campaignDelivery: { table: "campaign_deliveries", name: "x.name" },
  campaign: { table: "campaigns", name: "x.name" },
  campaignPiece: { table: "campaign_pieces", name: "x.name" },
  question: { table: PROJECT_QUESTIONS, name: "x.name", id: "key" },
  library: { table: ANSWER_LISTS, name: "x.name", id: "key" },
  answer: { table: "form_library_values", name: "x.name" },
};

/** What the reader may see beyond the log itself. */
export interface AuditViewer {
  canReadProjects: boolean;
}

export type AuditDbRow = Record<string, unknown> &
  AuditFacts & { id: number; about?: AuditAbout; subject_user_id: number | null };

interface NameRow {
  id: string;
  name: string | null;
  gone: boolean;
  hidden: boolean;
}

const isNumeric = (id: string) => /^\d{1,9}$/.test(id);

async function readNames(db: Queryable, kind: AuditRefKind, ids: string[]): Promise<NameRow[]> {
  const { table, name, id = "id", gone = "false", hidden = "false" } = SOURCES[kind];
  const byText = id !== "id";
  const known = byText ? ids : ids.filter(isNumeric);
  if (known.length === 0) return [];
  const { rows } = await db.query<NameRow>(
    `SELECT x.${id}::text AS id, ${name} AS name, (${gone}) AS gone, (${hidden}) AS hidden
       FROM ${table} x WHERE x.${id} = ANY($1::${byText ? "text" : "int"}[])`,
    [known],
  );
  return rows;
}

const NAME_KEYS = ["name", "title", "label", "display_name", "displayName"];

function recordedName(...snapshots: unknown[]): string | null {
  for (const snapshot of snapshots) {
    const data = auditData(snapshot);
    for (const key of NAME_KEYS) {
      const stored = data[key];
      // Some catalogues keep one text per language.
      const value = typeof stored === "string" ? stored : auditData(stored).es;
      if (typeof value === "string" && value && !isPrivateValue(value)) return value;
    }
  }
  return null;
}

/** People and projects are not recovered: their names left with them. */
const UNRECOVERABLE: ReadonlySet<AuditRefKind> = new Set(["user", "project"]);

/** What it was called the last time an entry said it. */
async function recoverNames(db: Queryable, refs: AuditRef[], names: AuditNames) {
  const missing = refs.filter(
    (ref) => !names[auditRefKey(ref)]?.name && !UNRECOVERABLE.has(ref.kind),
  );
  if (missing.length === 0) return;
  const pairs = missing.flatMap((ref) =>
    auditEntityTypesOf(ref.kind).map((type) => ({ ref, type })),
  );
  const { rows } = await db.query<{
    entity_type: string;
    entity_id: string;
    before: unknown;
    after: unknown;
  }>(
    `SELECT al.entity_type, al.entity_id, al.before, al.after
       FROM unnest($1::text[], $2::text[]) AS wanted(entity_type, entity_id)
       JOIN audit_log al USING (entity_type, entity_id)
      WHERE al.action IN ('create', 'created', 'update', 'updated', 'renamed', 'delete', 'deleted')
      ORDER BY al.id`,
    [pairs.map(({ type }) => type), pairs.map(({ ref }) => ref.id)],
  );
  for (const row of rows) {
    const pair = pairs.find(
      ({ type, ref }) => type === row.entity_type && ref.id === row.entity_id,
    );
    const name = recordedName(row.after, row.before);
    if (pair && name) names[auditRefKey(pair.ref)] = { name, gone: true };
  }
}

/** One query per kind of thing, whatever the number of entries. */
export async function resolveAuditNames(
  db: Queryable,
  rows: readonly AuditDbRow[],
  viewer: AuditViewer,
): Promise<AuditNames> {
  const refs = new Map<string, AuditRef>();
  for (const row of rows)
    for (const ref of [...auditRefs(row), ...Object.values(row.about ?? {})])
      refs.set(auditRefKey(ref), ref);

  const byKind = new Map<AuditRefKind, string[]>();
  for (const { kind, id } of refs.values()) byKind.set(kind, [...(byKind.get(kind) ?? []), id]);

  const names: AuditNames = {};
  await Promise.all(
    [...byKind].map(async ([kind, ids]) => {
      const secret = kind === "project" && !viewer.canReadProjects;
      const found = new Map((await readNames(db, kind, ids)).map((row) => [row.id, row]));
      for (const id of ids)
        names[auditRefKey({ kind, id })] = secret
          ? { name: null, hidden: true }
          : presentName(kind, found.get(id));
    }),
  );
  // Renamed or deleted since: the entry itself may still say what it was called.
  for (const row of rows) {
    const slot = auditOwnSlot(row.entity_type);
    const own = slot && auditAbout(row)[slot];
    const name = own && names[auditRefKey(own)];
    if (!own || !name || name.name || name.hidden || UNRECOVERABLE.has(own.kind)) continue;
    const recorded = recordedName(row.before, row.after);
    if (recorded) names[auditRefKey(own)] = { name: recorded, gone: true };
  }
  await recoverNames(
    db,
    [...refs.values()].filter((ref) => !names[auditRefKey(ref)]?.hidden),
    names,
  );
  return names;
}

function presentName(kind: AuditRefKind, row: NameRow | undefined): AuditName {
  if (!row) return { name: null, gone: true };
  if (row.hidden) return { name: null, hidden: true };
  if (!row.gone) return { name: row.name };
  return { name: kind === "user" ? null : row.name, gone: true };
}

interface DuplicateCase {
  id: string;
  application_id: number;
  kept: number | null;
  people: number[];
}

interface Turn {
  id: string;
  repo_id: number;
  challenge_id: number;
}

/** What only the database knows: whose application it was, which project had the turn. */
export async function addAuditContext(db: Queryable, rows: AuditDbRow[]): Promise<void> {
  const idsOf = (...types: string[]) =>
    rows
      .filter((row) => types.includes(row.entity_type) && isNumeric(row.entity_id))
      .map((row) => row.entity_id);
  const [turns, responses, visits, duplicates] = await Promise.all([
    readRows<Turn>(
      db,
      "SELECT id::text, repo_id, challenge_id FROM queue_entries WHERE id = ANY($1::int[])",
      idsOf("queue_entry", "attempt_review"),
    ),
    readRows<{ id: string; application_id: number }>(
      db,
      "SELECT id::text, application_id FROM application_responses WHERE id = ANY($1::int[])",
      idsOf("application_response"),
    ),
    readRows<{ id: string; activity_id: number }>(
      db,
      "SELECT id::text, activity_id FROM activity_logs WHERE id = ANY($1::int[])",
      idsOf("presence_activity"),
    ),
    readRows<DuplicateCase>(
      db,
      `SELECT c.id::text, c.application_id,
              (SELECT user_id FROM application_responses WHERE id = c.kept_response_id) AS kept,
              ARRAY(SELECT user_id FROM application_responses
                     WHERE id IN (c.first_response_id, c.second_response_id) ORDER BY id) AS people
         FROM application_duplicate_cases c WHERE c.id = ANY($1::int[])`,
      idsOf("application_duplicate_case"),
    ),
  ]);
  for (const row of rows) {
    const about: AuditAbout = {};
    const type = row.entity_type;
    const turn = ["queue_entry", "attempt_review"].includes(type) && turns.get(row.entity_id);
    if (turn) {
      about.project = { kind: "project", id: String(turn.repo_id) };
      about.challenge = { kind: "challenge", id: String(turn.challenge_id) };
    }
    const response = type === "application_response" && responses.get(row.entity_id);
    if (response) about.application = { kind: "application", id: String(response.application_id) };
    const visit = type === "presence_activity" && visits.get(row.entity_id);
    if (visit) about.activity = { kind: "activity", id: String(visit.activity_id) };
    const duplicate = type === "application_duplicate_case" && duplicates.get(row.entity_id);
    if (duplicate) {
      about.application = { kind: "application", id: String(duplicate.application_id) };
      if (duplicate.kept) about.person = { kind: "user", id: String(duplicate.kept) };
      row.things = duplicate.people.map((id) => ({ kind: "user", id: String(id) }));
    }
    row.about = about;
  }
}

async function readRows<T extends { id: string }>(
  db: Queryable,
  sql: string,
  ids: string[],
): Promise<Map<string, T>> {
  if (ids.length === 0) return new Map();
  const { rows } = await db.query<T>(sql, [ids]);
  return new Map(rows.map((row) => [row.id, row]));
}

/** Enough to find a person or a thing by name; a search that matches more is not a name yet. */
const SEARCH_LIMIT = 200;

export interface AuditSearchMatch {
  people: number[];
  entityTypes: string[];
  entityIds: string[];
}

export async function findAuditMatches(
  db: Queryable,
  tokens: string[],
  viewer: AuditViewer,
): Promise<AuditSearchMatch> {
  const kinds = (Object.keys(SOURCES) as AuditRefKind[]).filter(
    (kind) => kind !== "user" && (kind !== "project" || viewer.canReadProjects),
  );
  const { rows } = await db.query<{ kind: AuditRefKind; id: string }>(
    [
      `(SELECT 'user' AS kind, x.id::text AS id FROM users x
         WHERE x.account_state = 'active'
           AND ${matchesAllTokens("concat_ws(' ', x.name, x.surname, x.email)", "$1")}
         LIMIT ${SEARCH_LIMIT})`,
      ...kinds.map((kind) => {
        const { table, name, id = "id", hidden = "false" } = SOURCES[kind];
        return `(SELECT '${kind}', x.${id}::text FROM ${table} x
           WHERE NOT (${hidden}) AND ${matchesAllTokens(name, "$1")} LIMIT ${SEARCH_LIMIT})`;
      }),
    ].join(" UNION ALL "),
    [tokens],
  );
  const things = rows
    .filter((row) => row.kind !== "user")
    .flatMap((row) => auditEntityTypesOf(row.kind).map((type) => ({ type, id: row.id })));
  return {
    people: rows.filter((row) => row.kind === "user").map((row) => Number(row.id)),
    entityTypes: things.map(({ type }) => type),
    entityIds: things.map(({ id }) => id),
  };
}
