import { AUDIT_HISTORIES, type AuditHistoryKind } from "@hackos/shared/audit-about";
import type { AuditArea } from "@hackos/shared/audit-events";
import {
  type AuditNames,
  auditEntityTypesIn,
  sensitiveAuditEvents,
} from "@hackos/shared/audit-sentence";
import type { Queryable } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { presentAuditRow } from "../../lib/audit-payload.js";
import { likeTokens } from "../../lib/like.js";
import {
  type AuditDbRow,
  type AuditViewer,
  addAuditContext,
  findAuditMatches,
  resolveAuditNames,
} from "./audit-names.js";

/** H53: admin read view over audit_log (AUDIT_READ). */

export interface AuditFilters {
  requestId?: string;
  entityType?: string;
  entityId?: string;
  /** One thing with its own page. The settings are one thing without an id. */
  about?: { kind: AuditHistoryKind; id: string | null };
  area?: AuditArea;
  actorId?: number;
  subjectUserId?: number;
  userId?: number;
  actorQuery?: string;
  search?: string;
  action?: string;
  events?: { entityType: string; action: string }[];
  dateFrom?: string;
  dateTo?: string;
  sensitive?: boolean;
  limit: number;
  offset: number;
}

export interface AuditPage {
  items: Record<string, unknown>[];
  names: AuditNames;
}

export interface AuditQueryResult extends AuditPage {
  total: number;
}

export interface AuditEntryResult extends Record<string, unknown> {
  names: AuditNames;
  /** Written by the same request. */
  related: Record<string, unknown>[];
  /** The entries about the same thing right before and after this one. */
  nearby: Record<string, unknown>[];
}

export interface AuditVocabularyEntry {
  action: string;
  entity_type: string;
}

const SELECT_ROWS = `SELECT al.*, u.name AS actor_name, u.surname AS actor_surname, u.email AS actor_email,
    NULLIF(concat_ws(' ', i.name, i.surname), '') AS initiator_name
  FROM audit_log al
  LEFT JOIN users u ON u.id = al.actor_id AND u.account_state = 'active'
  LEFT JOIN users i ON i.id = al.initiated_by AND i.account_state = 'active'`;

async function presentRows(
  db: Queryable,
  rows: AuditDbRow[],
  viewer: AuditViewer,
): Promise<AuditPage> {
  const items = (await restoreWalletBroadcasts(db, rows)).map(presentAuditRow) as AuditDbRow[];
  await addAuditContext(db, items);
  return { items, names: await resolveAuditNames(db, items, viewer) };
}

/** `$n` for each value, in order. */
class Conditions {
  readonly params: unknown[] = [];
  readonly sql: string[] = [];

  add(build: (ref: (value: unknown) => string) => string): void {
    this.sql.push(
      build((value) => {
        this.params.push(value);
        return `$${this.params.length}`;
      }),
    );
  }

  get where(): string {
    return this.sql.length > 0 ? `WHERE ${this.sql.join(" AND ")}` : "";
  }
}

/** Names are looked up first, so the log itself is only ever filtered by id. */
async function addSearch(
  db: Queryable,
  conditions: Conditions,
  filters: AuditFilters,
  viewer: AuditViewer,
): Promise<void> {
  if (filters.actorQuery) {
    const { people } = await findAuditMatches(db, likeTokens(filters.actorQuery), viewer);
    conditions.add((ref) => {
      const ids = ref(people);
      return `(al.actor_id = ANY(${ids}::int[]) OR al.initiated_by = ANY(${ids}::int[]))`;
    });
  }
  if (filters.search) {
    const found = await findAuditMatches(db, likeTokens(filters.search), viewer);
    conditions.add((ref) => {
      const ids = ref(found.people);
      return `(al.actor_id = ANY(${ids}::int[]) OR al.initiated_by = ANY(${ids}::int[])
        OR al.subject_user_id = ANY(${ids}::int[])
        OR (al.entity_type, al.entity_id) IN (SELECT * FROM unnest(${ref(found.entityTypes)}::text[], ${ref(found.entityIds)}::text[])))`;
    });
  }
}

function addEvents(conditions: Conditions, events: NonNullable<AuditFilters["events"]>): void {
  conditions.add(
    (ref) =>
      `(al.entity_type, al.action) IN (SELECT * FROM unnest(${ref(events.map((event) => event.entityType))}::text[], ${ref(events.map((event) => event.action))}::text[]))`,
  );
}

/** The id leads when an entry is about two things: "form:person". */
const TWO_IDS: ReadonlySet<string> = new Set(["application_late_grant"]);

function addAbout(conditions: Conditions, { kind, id }: NonNullable<AuditFilters["about"]>): void {
  const types: readonly string[] = AUDIT_HISTORIES[kind];
  conditions.add((ref) => {
    if (id === null) return `al.entity_type = ANY(${ref(types)}::text[])`;
    const whole = types.filter((type) => !TWO_IDS.has(type));
    const leading = types.filter((type) => TWO_IDS.has(type));
    const own = ref(id);
    const exact = `(al.entity_type = ANY(${ref(whole)}::text[]) AND al.entity_id = ${own})`;
    if (leading.length === 0) return exact;
    return `(${exact} OR (al.entity_type = ANY(${ref(leading)}::text[])
      AND split_part(al.entity_id, ':', 1) = ${own}))`;
  });
}

function addFilters(conditions: Conditions, filters: AuditFilters): void {
  const { requestId, entityType, entityId, actorId, subjectUserId, userId } = filters;
  if (requestId) conditions.add((ref) => `al.request_id = ${ref(requestId)}::uuid`);
  // Every code is lower case, so only what was asked for needs folding.
  if (entityType) conditions.add((ref) => `al.entity_type = ${ref(entityType.toLowerCase())}`);
  if (entityId) conditions.add((ref) => `al.entity_id = ${ref(entityId)}`);
  if (filters.about) addAbout(conditions, filters.about);
  if (filters.area) {
    const types = auditEntityTypesIn(filters.area);
    conditions.add((ref) => `al.entity_type = ANY(${ref(types)}::text[])`);
  }
  if (actorId !== undefined) {
    conditions.add((ref) => {
      const id = ref(actorId);
      return `(al.actor_id = ${id} OR al.initiated_by = ${id})`;
    });
  }
  if (subjectUserId !== undefined)
    conditions.add((ref) => `al.subject_user_id = ${ref(subjectUserId)}`);
  if (userId !== undefined) {
    conditions.add((ref) => {
      const id = ref(userId);
      return `(al.subject_user_id = ${id} OR al.actor_id = ${id} OR al.initiated_by = ${id})`;
    });
  }
  const { action, events } = filters;
  if (action) conditions.add((ref) => `al.action = ${ref(action.toLowerCase())}`);
  if (events?.length) addEvents(conditions, events);
  if (filters.sensitive) addEvents(conditions, sensitiveAuditEvents());
  if (filters.dateFrom) conditions.add((ref) => `al.created_at >= ${ref(filters.dateFrom)}`);
  if (filters.dateTo) conditions.add((ref) => `al.created_at <= ${ref(filters.dateTo)}`);
}

export async function queryAuditLog(
  db: Queryable,
  filters: AuditFilters,
  viewer: AuditViewer,
): Promise<AuditQueryResult> {
  const conditions = new Conditions();
  addFilters(conditions, filters);
  await addSearch(db, conditions, filters, viewer);
  const { where, params } = conditions;
  const [{ rows }, { rows: counted }] = await Promise.all([
    db.query<AuditDbRow>(
      `${SELECT_ROWS} ${where} ORDER BY al.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, filters.limit, filters.offset],
    ),
    db.query<{ count: number }>(`SELECT count(*)::int AS count FROM audit_log al ${where}`, params),
  ]);
  return { ...(await presentRows(db, rows, viewer)), total: counted[0]?.count ?? 0 };
}

/** The newest entries of a filtered list, and the entry that says somebody took them. */
export const AUDIT_EXPORT_LIMIT = 5000;

export async function exportAuditLog(
  db: Queryable,
  actorId: number,
  filters: Omit<AuditFilters, "limit" | "offset">,
  viewer: AuditViewer,
): Promise<AuditQueryResult> {
  const page = await queryAuditLog(
    db,
    { ...filters, limit: AUDIT_EXPORT_LIMIT, offset: 0 },
    viewer,
  );
  await audit(db, {
    actorId,
    entityType: "audit_export",
    entityId: "log",
    action: "export",
    after: { count: page.items.length },
  });
  return page;
}

/** H53: Wallet broadcast payloads are immutable and can recover a previously minimized copy. */
async function restoreWalletBroadcasts(db: Queryable, rows: AuditDbRow[]) {
  const ids = rows
    .filter(
      (row) =>
        row.entity_type === "wallet_operation" &&
        row.after !== null &&
        typeof row.after === "object" &&
        (row.after as Record<string, unknown>).translations === "[private]",
    )
    .map((row) => String(row.entity_id));
  if (ids.length === 0) return rows;
  const { rows: operations } = await db.query<{ id: string; translations: unknown }>(
    `SELECT id::text, translations FROM wallet_operations
     WHERE id::text = ANY($1::text[]) AND kind = 'alert' AND translations IS NOT NULL`,
    [ids],
  );
  const translations = new Map(
    operations.map((operation) => [operation.id, operation.translations]),
  );
  return rows.map((row) =>
    translations.has(String(row.entity_id)) && row.entity_type === "wallet_operation"
      ? {
          ...row,
          after: {
            ...(row.after as Record<string, unknown>),
            translations: translations.get(String(row.entity_id)),
          },
        }
      : row,
  );
}

const RELATED_LIMIT = 50;
const NEARBY_EACH_SIDE = 3;

export async function queryAuditEntry(
  db: Queryable,
  id: number,
  viewer: AuditViewer,
): Promise<AuditEntryResult | null> {
  const { rows: found } = await db.query<AuditDbRow>(`${SELECT_ROWS} WHERE al.id = $1`, [id]);
  const [row] = found;
  if (!row) return null;
  const same = [row.entity_type, row.entity_id, id, NEARBY_EACH_SIDE];
  const [related, older, newer] = await Promise.all([
    row.request_id
      ? db.query<AuditDbRow>(
          `${SELECT_ROWS} WHERE al.request_id = $1 AND al.id <> $2 ORDER BY al.id LIMIT $3`,
          [row.request_id, id, RELATED_LIMIT],
        )
      : { rows: [] },
    db.query<AuditDbRow>(
      `${SELECT_ROWS} WHERE al.entity_type = $1 AND al.entity_id = $2 AND al.id < $3
       ORDER BY al.id DESC LIMIT $4`,
      same,
    ),
    db.query<AuditDbRow>(
      `${SELECT_ROWS} WHERE al.entity_type = $1 AND al.entity_id = $2 AND al.id > $3
       ORDER BY al.id LIMIT $4`,
      same,
    ),
  ]);
  const inRequest = new Set(related.rows.map((item) => item.id));
  const around = [...newer.rows.reverse(), ...older.rows].filter((item) => !inRequest.has(item.id));
  const { items, names } = await presentRows(db, [row, ...related.rows, ...around], viewer);
  const [entry, ...others] = items;
  if (!entry) return null;
  return {
    ...entry,
    names,
    related: others.slice(0, related.rows.length),
    nearby: others.slice(related.rows.length),
  };
}

/** Read from the table itself, so there is no registry to maintain. */
export async function queryAuditActionVocabulary(db: Queryable): Promise<AuditVocabularyEntry[]> {
  const { rows } = await db.query(
    `SELECT DISTINCT action, entity_type FROM audit_log ORDER BY action, entity_type`,
  );
  return rows;
}
