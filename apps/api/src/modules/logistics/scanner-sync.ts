import { CAPABILITIES } from "@hackos/shared/capabilities";
import { pool } from "../../db/pool.js";
import { isSyntheticOperator, scannerSubjectScope } from "../../lib/fixture-subject-scope.js";
import { photoUrl } from "../../lib/profile-files.js";
import type { Language } from "../notifications/translate/index.js";
import { scannableActivitySql, scannableCategoriesParam } from "./scannable.js";

/**
 * Who may read the scanner roster. The photo route admits the same holders to
 * every photo the roster links, so both read this one list. Staff identify the
 * person in front of them, so the roster photo does not depend on the public
 * profile's photo switch (#934).
 */
export const SCANNER_ROSTER_CAPABILITIES = [
  CAPABILITIES.ACCREDIT_SCAN,
  CAPABILITIES.PRESENCE_SCAN,
  CAPABILITIES.ACTIVITY_SCAN,
  CAPABILITIES.LOGISTICS_STATS,
  CAPABILITIES.SCHEDULE_MANAGE,
] as const;

const orNull = <T>(value: T | null | undefined): T | null => value ?? null;
const isoOrNull = (value: unknown): string | null =>
  value instanceof Date ? value.toISOString() : null;

// biome-ignore lint/suspicious/noExplicitAny: raw pg row from the snapshot query
function snapshotPerson(row: any) {
  return {
    userId: row.id as number,
    email: row.email as string,
    role: orNull<string>(row.role),
    hasCapabilities: Boolean(row.has_capabilities),
    isEnterpriseJudge: Boolean(row.is_enterprise_judge),
    eventAccess: Boolean(row.event_access),
    ticketToken: orNull<string>(row.ticket_token),
    badgeId: orNull<string>(row.badge_id),
    revokedBadgeIds: (row.badge_id_history as string[]) ?? [],
    name: orNull<string>(row.name),
    surname: orNull<string>(row.surname),
    photoUrl: photoUrl(Number(row.id), orNull<string>(row.photo_key)),
    dni: orNull<string>(row.dni),
    accepted: Boolean(row.accepted),
    confirmed: Boolean(row.confirmed),
    intolerances: row.intolerances as Array<{ id: number; label: Record<string, string> }>,
    foodIntoleranceNotes: orNull<string>(row.food_intolerance_notes),
    notes: orNull<string>(row.notes),
    lastPresenceKind: orNull<"in" | "out">(row.last_presence_kind),
    lastPresenceAt: isoOrNull(row.last_presence_at),
  };
}

// biome-ignore lint/suspicious/noExplicitAny: raw pg row from the snapshot query
function snapshotActivity(row: any) {
  return {
    id: row.id as number,
    name: row.name as string,
    category: row.category as string,
    requiresScan: Boolean(row.requires_scan),
    startsAt: isoOrNull(row.starts_at),
    // H50 extension: mirrors the linked schedule item's translations (H25/H26
    // scanner stations), same fields as schedule's own snapshot read.
    primaryLanguage: (row.primary_language as Language | null) ?? "es",
    nameI18n: (row.name_i18n as Record<string, string> | null) ?? {},
    descriptionI18n: (row.description_i18n as Record<string, string | null> | null) ?? {},
  };
}

/**
 * H22-H26 scanner seed/sync payload. Native scanners keep this deliberately
 * small dataset in SQLite: identity/card data needed at the point of scan,
 * current and historical badge mappings, scannable activities and per-person
 * scan counts. Mutations still go through the existing server
 * endpoints and are replayed with Idempotency-Key headers.
 *
 * The payload is a full snapshot rather than a cursor delta. Badge history has
 * no per-value timestamp, and treating the response as replace-all makes a
 * missed sync harmless: every successful refresh converges to server truth.
 */
export async function scannerSnapshot(actorId?: number) {
  const fixtureOnly = actorId != null && (await isSyntheticOperator(pool, actorId));
  // Synthetic review staff must only see the three synthetic participant
  // fixtures. Real event scanners, however, need every active attendee type
  // (mentors, sponsors, judges and capability holders included); the role
  // stats read model and the mobile role filter already use that full roster.
  const subjectScope = scannerSubjectScope(fixtureOnly);
  // The snapshot is replace-all. Retired credentials are represented by
  // keyed digests centrally and are intentionally not sent back to every
  // scanner as raw bearer values. A stale queued mutation is rejected by the
  // server; the local roster still includes per-person historical badge ids
  // for immediate operator feedback.
  const [peopleResult, activitiesResult, statesResult] = await Promise.all([
    pool.query(
      `SELECT u.id, u.email, u.name, u.surname, u.dni,
              -- A badge only identifies someone in the edition it was assigned in;
              -- the history likewise only revokes within the edition it was released in.
              CASE WHEN u.badge_event_key = current_edition() THEN u.badge_id END AS badge_id,
              COALESCE((
                SELECT array_agg(h.badge_id ORDER BY h.released_at, h.badge_id)
                  FROM badge_id_history h
                 WHERE h.user_id = u.id AND h.event_key = current_edition()
              ), ARRAY[]::text[]) AS badge_id_history,
              u.food_intolerance_notes, u.notes,
              u.photo_key,
              CASE WHEN EXISTS (
                SELECT 1 FROM user_event_access uea WHERE uea.user_id = u.id
              ) THEN t.token ELSE NULL END AS ticket_token,
              EXISTS (
                SELECT 1 FROM user_event_access uea WHERE uea.user_id = u.id
              ) AS event_access,
              -- H8 full-replacement: a person's scanner-facing "role" is
              -- simply their highest-visible role name (identity/role.ts's
              -- getHighestVisibleRoleName — this is its bulk-query
              -- equivalent via user_effective_role_name). No separate
              -- admin/judge/sponsor/staff bucket.
              uern.role_name AS role,
              -- H8: the scanner's own operational grouping (door-scan
              -- relevance) can no longer read this off a badge_category
              -- column, since role names are now free text with no fixed
              -- "admin"/"staff" spelling. These mirror stats.ts's
              -- scannerRoleStats is_operational/enterprise-judge checks --
              -- the real underlying data those groupings always used. Ticket
              -- entitlement itself comes only from user_event_access above.
              EXISTS (
                SELECT 1 FROM user_effective_capabilities uec WHERE uec.user_id = u.id
              ) AS has_capabilities,
              EXISTS (
                SELECT 1 FROM enterprise_judge_links j
                  JOIN enterprises en ON en.id = j.enterprise_id AND en.event_key = current_edition()
                 WHERE j.user_id = u.id
              ) AS is_enterprise_judge,
              EXISTS (
                SELECT 1 FROM application_responses ar
                  JOIN applications ap ON ap.id = ar.application_id AND ap.event_key = current_edition()
                 WHERE ar.user_id = u.id
                   AND ar.status IN ('accepted_internal', 'accepted', 'confirmed')
              ) AS accepted,
              EXISTS (
                SELECT 1 FROM application_responses ar
                  JOIN applications ap ON ap.id = ar.application_id AND ap.event_key = current_edition()
                 WHERE ar.user_id = u.id AND ar.status = 'confirmed'
              ) AS confirmed,
              COALESCE((
                SELECT jsonb_agg(jsonb_build_object('id', fi.id, 'label', fi.label) ORDER BY fi.id)
                  FROM food_intolerances fi
                 WHERE fi.id = ANY(u.food_intolerances)
              ), '[]'::jsonb) AS intolerances,
              last_presence.kind AS last_presence_kind,
              last_presence.scanned_at AS last_presence_at
         FROM users u
         LEFT JOIN user_effective_role_name uern ON uern.user_id = u.id
         LEFT JOIN tickets t ON t.user_id = u.id AND t.event_key = current_edition()
         -- Anonymized profiles (H54) must never reach a scanner's local store.
         LEFT JOIN LATERAL (
           -- As-of-now, like presenceScan's session guard: a future scheduled
           -- entry (accreditation's presence_auto_entry_at) must not make
           -- scanners believe the session is already open.
           SELECT tl.kind, tl.scanned_at
             FROM time_logs tl
            WHERE tl.user_id = u.id AND tl.scanned_at <= now()
              AND tl.event_key = current_edition()
            ORDER BY tl.scanned_at DESC, tl.id DESC
            LIMIT 1
         ) last_presence ON true
        WHERE u.account_state = 'active' AND u.anonymized_at IS NULL${subjectScope}
        ORDER BY u.id`,
    ),
    pool.query(
      `SELECT a.id, a.name, a.category, a.requires_scan, s.starts_at,
              a.primary_language, a.name_i18n, a.description_i18n
         FROM activities a
         LEFT JOIN schedule s ON s.id = a.schedule_id
        WHERE a.event_key = current_edition() AND ${scannableActivitySql()}
        ORDER BY s.starts_at ASC NULLS LAST, a.name ASC, a.id ASC`,
      [scannableCategoriesParam()],
    ),
    pool.query(
      `SELECT user_id, activity_id, count(*)::int AS scan_count
         FROM activity_logs al
         JOIN activities a ON a.id = al.activity_id AND a.event_key = current_edition()
         JOIN users u ON u.id = al.user_id
        WHERE u.account_state = 'active' AND u.anonymized_at IS NULL
          ${subjectScope}
        GROUP BY user_id, activity_id`,
    ),
  ]);

  return {
    generatedAt: new Date().toISOString(),
    people: peopleResult.rows.map(snapshotPerson),
    activities: activitiesResult.rows.map(snapshotActivity),
    activityStates: statesResult.rows.map((row) => ({
      userId: row.user_id as number,
      activityId: row.activity_id as number,
      count: row.scan_count as number,
    })),
    // Kept as empty compatibility fields for older clients. Raw global
    // retired credentials are never distributed by the central snapshot.
    revokedBadgeIds: [],
    revokedTicketTokens: [],
  };
}
