import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { AttendanceKind } from "@hackos/shared/onboarding";
import type { Queryable } from "../../db/pool.js";
import { pool, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { currentEventKey } from "../../lib/event-context.js";
import type { LocalizedContentSource } from "../../lib/localized-content.js";
import { BadRequestError, NotFoundError } from "../../runtime/errors.js";
import { broadcastRsvpSettings } from "./broadcast.js";
import { CUTOFF_HOURS_SQL, mealKinds } from "./service.js";
import { type RsvpSummary, rsvpSummaries } from "./summary.js";

/**
 * Settings are per event key: a new edition starts with none while earlier ones stay as history.
 */

export interface RsvpSettings {
  activityId: number;
  scheduleId: number;
  isMeal: boolean;
  enabled: boolean;
  kinds: AttendanceKind[];
  /** Holding any of them is enough. */
  roleIds: number[];
  nameI18n: Record<string, string> | null;
  descriptionI18n: Record<string, string> | null;
  rsvpDate: string | null;
  closesAt: string | null;
  /** What blank fields resolve to. */
  defaults: { name: string; description: string | null; date: string; closesAt: string };
  counts: RsvpSummary | null;
}

export interface RsvpSettingsInput {
  enabled: boolean;
  kinds: AttendanceKind[];
  roleIds: number[];
  nameI18n: Record<string, string> | null;
  descriptionI18n: Record<string, string> | null;
  rsvpDate: string | null;
  closesAt: string | null;
}

interface SettingsRow {
  activity_id: number;
  schedule_id: number;
  is_meal: boolean;
  name: string;
  description: string | null;
  starts_at: Date;
  default_closes_at: Date;
  enabled: boolean | null;
  kinds: string[] | null;
  role_ids: number[] | null;
  name_i18n: Record<string, string> | null;
  description_i18n: Record<string, string> | null;
  rsvp_date: Date | null;
  closes_at: Date | null;
}

const SETTINGS_SQL = `
  SELECT a.id AS activity_id, a.schedule_id, (a.category = ANY($3::text[])) AS is_meal,
         a.name, a.description, s.starts_at,
         s.starts_at - make_interval(hours => ${CUTOFF_HOURS_SQL}) AS default_closes_at,
         st.enabled, st.kinds, st.role_ids, st.name_i18n, st.description_i18n,
         st.rsvp_date, st.closes_at
    FROM activities a
    JOIN schedule s ON s.id = a.schedule_id
    LEFT JOIN activity_rsvp_settings st ON st.activity_id = a.id AND st.event_key = $2
   WHERE a.schedule_id = $1`;

function shape(row: SettingsRow, counts: RsvpSummary | null): RsvpSettings {
  return {
    activityId: row.activity_id,
    scheduleId: row.schedule_id,
    isMeal: row.is_meal,
    enabled: row.enabled ?? false,
    kinds: (row.kinds ?? []) as AttendanceKind[],
    roleIds: row.role_ids ?? [],
    nameI18n: row.name_i18n,
    descriptionI18n: row.description_i18n,
    rsvpDate: row.rsvp_date?.toISOString() ?? null,
    closesAt: row.closes_at?.toISOString() ?? null,
    defaults: {
      name: row.name,
      description: row.description,
      date: row.starts_at.toISOString(),
      closesAt: row.default_closes_at.toISOString(),
    },
    counts,
  };
}

export async function getRsvpSettings(actorId: number, scheduleId: number): Promise<RsvpSettings> {
  const eventKey = await currentEventKey(pool);
  const { rows } = await pool.query<SettingsRow>(SETTINGS_SQL, [scheduleId, eventKey, mealKinds()]);
  if (!rows[0]) throw new NotFoundError("Schedule entry has no activity", { scheduleId });
  const [counts] = await rsvpSummaries(actorId, { activityId: rows[0].activity_id });
  return shape(rows[0], counts ?? null);
}

export function validateRsvpSettings(input: RsvpSettingsInput, isMeal: boolean): void {
  if (input.enabled && input.kinds.length === 0 && input.roleIds.length === 0) {
    throw new BadRequestError("Choose who is asked", { code: "rsvp_kinds_required" });
  }
  if (
    new Set(input.kinds).size !== input.kinds.length ||
    new Set(input.roleIds).size !== input.roleIds.length
  ) {
    throw new BadRequestError("Duplicate audience", { code: "rsvp_kinds_duplicate" });
  }
  if (isMeal && input.kinds.includes("participant")) {
    throw new BadRequestError("Meals are not offered to participants", {
      code: "rsvp_participants_excluded",
    });
  }
}

export async function assertRsvpRoles(db: Queryable, roleIds: readonly number[]): Promise<void> {
  if (roleIds.length === 0) return;
  const { rows } = await db.query<{ id: number }>(
    `SELECT id FROM roles WHERE id = ANY($1::int[]) AND is_visible AND deleted_at IS NULL`,
    [roleIds],
  );
  if (rows.length !== new Set(roleIds).size) {
    throw new BadRequestError("Choose publicly visible roles", {
      code: ERROR_REASONS.RSVP_ROLE_INVALID,
    });
  }
}

function clean(map: Record<string, string> | null): Record<string, string> | null {
  if (!map) return null;
  const entries = Object.entries(map)
    .map(([k, v]) => [k, v.trim()] as const)
    .filter(([, v]) => v.length > 0);
  return entries.length > 0 ? Object.fromEntries(entries) : null;
}

/**
 * Existing answers are never touched; narrowing `kinds` only stops counting and asking the excluded
 * kinds.
 */
export async function putRsvpSettings(
  actorId: number,
  scheduleId: number,
  body: Omit<RsvpSettingsInput, "roleIds"> & { roleIds?: number[] },
): Promise<RsvpSettings> {
  const activityId = await withTransaction(async (client) => {
    const eventKey = await currentEventKey(client);
    const { rows: activities } = await client.query<{ id: number; is_meal: boolean }>(
      `SELECT id, (category = ANY($2::text[])) AS is_meal FROM activities
        WHERE schedule_id = $1 FOR UPDATE`,
      [scheduleId, mealKinds()],
    );
    const activity = activities[0];
    if (!activity) throw new NotFoundError("Schedule entry has no activity", { scheduleId });
    const { rows: previous } = await client.query<{ role_ids: number[] }>(
      `SELECT enabled, kinds, role_ids, name_i18n, description_i18n, rsvp_date, closes_at
         FROM activity_rsvp_settings WHERE activity_id = $1 AND event_key = $2 FOR UPDATE`,
      [activity.id, eventKey],
    );
    const input = { ...body, roleIds: body.roleIds ?? previous[0]?.role_ids ?? [] };
    validateRsvpSettings(input, activity.is_meal);
    await assertRsvpRoles(client, input.roleIds);
    const next = {
      enabled: input.enabled,
      kinds: [...input.kinds].sort((a, b) => a.localeCompare(b)),
      role_ids: [...input.roleIds].sort((a, b) => a - b),
      name_i18n: clean(input.nameI18n),
      description_i18n: clean(input.descriptionI18n),
      rsvp_date: input.rsvpDate ? new Date(input.rsvpDate).toISOString() : null,
      closes_at: input.closesAt ? new Date(input.closesAt).toISOString() : null,
    };
    await client.query(
      `INSERT INTO activity_rsvp_settings
         (activity_id, event_key, enabled, kinds, role_ids, name_i18n, description_i18n,
          rsvp_date, closes_at)
       VALUES ($1, $2, $3, $4::text[], $5::int[], $6, $7, $8, $9)
       ON CONFLICT (activity_id, event_key) DO UPDATE
         SET enabled = EXCLUDED.enabled, kinds = EXCLUDED.kinds, role_ids = EXCLUDED.role_ids,
             name_i18n = EXCLUDED.name_i18n, description_i18n = EXCLUDED.description_i18n,
             rsvp_date = EXCLUDED.rsvp_date, closes_at = EXCLUDED.closes_at,
             updated_at = now()`,
      [
        activity.id,
        eventKey,
        next.enabled,
        next.kinds,
        next.role_ids,
        next.name_i18n,
        next.description_i18n,
        next.rsvp_date,
        next.closes_at,
      ],
    );
    // R033: public event content, safe to keep in the audit trail.
    await audit(client, {
      actorId,
      entityType: "schedule",
      entityId: scheduleId,
      action: "rsvp_settings.updated",
      before: previous[0] ?? null,
      after: next,
    });
    return activity.id;
  });
  await broadcastRsvpSettings([activityId]);
  return getRsvpSettings(actorId, scheduleId);
}

/** Blank names fall back to the schedule item's, so only written ones need translations. */
export const rsvpTexts: LocalizedContentSource = {
  type: "rsvp",
  async list(db) {
    const { rows } = await db.query(
      `SELECT st.activity_id, a.name, st.name_i18n, st.description_i18n
         FROM activity_rsvp_settings st JOIN activities a ON a.id = st.activity_id
        WHERE st.event_key = current_edition() AND st.enabled ORDER BY a.name, a.id`,
    );
    return rows.map((row) => ({
      id: String(row.activity_id),
      label: row.name,
      content: { name: row.name_i18n, description: row.description_i18n },
    }));
  },
  async edit(actorId, id, change) {
    await withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT st.name_i18n, st.description_i18n, a.schedule_id
           FROM activity_rsvp_settings st JOIN activities a ON a.id = st.activity_id
          WHERE st.activity_id = $1 AND st.event_key = current_edition() FOR UPDATE OF a, st`,
        [id],
      );
      if (!rows[0]) throw new NotFoundError("Schedule entry has no activity", { id });
      const { schedule_id: scheduleId, ...before } = rows[0];
      const next = change({ name: before.name_i18n, description: before.description_i18n });
      const after = { name_i18n: next.name, description_i18n: next.description };
      await client.query(
        `UPDATE activity_rsvp_settings SET name_i18n = $2, description_i18n = $3
          WHERE activity_id = $1 AND event_key = current_edition()`,
        [id, after.name_i18n, after.description_i18n],
      );
      await audit(client, {
        actorId,
        entityType: "schedule",
        entityId: scheduleId,
        action: "rsvp_settings.updated",
        before,
        after,
      });
    });
    await broadcastRsvpSettings([Number(id)]);
  },
};
