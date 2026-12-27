import type {
  AdminEditionSummary,
  EditionStatus,
  EditionSummary,
  MyEditionsResponse,
} from "@hackos/shared/editions";
import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import type pg from "pg";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { afterCommit } from "../../lib/after-commit.js";
import { audit } from "../../lib/audit.js";
import { GLOBAL_ADMIN_SQL } from "../../lib/edition.js";
import { type EventSettings, lockEventSettings, readEventSettings } from "../../lib/event-info.js";
import { requestLiveActivitySync } from "../../lib/live-activities-kick.js";
import { broadcast } from "../../lib/sse.js";
import {
  BadRequestError,
  ConflictError,
  EditionClosedError,
  NotFoundError,
} from "../../runtime/errors.js";
import {
  broadcastQueueEventWithMarker,
  queueEntryFixtureMarkers,
  queueRoomFixtureMarkers,
} from "../queue/broadcast.js";
import type { QueueEntryRow } from "../queue/types.js";
import { cancelPendingEventReminder } from "../reminders/event-reminders.js";
import { propagateEventConfigChange } from "./propagate.js";

/**
 * docs/multi-edition-plan.md §3-§4, H53. each edition keeps its own settings in its row, so
 * changing edition only moves `is_current`. People's data is never copied, and closing notifies
 * nobody.
 */

interface EditionRow {
  event_key: string;
  name: string;
  status: EditionStatus;
  starts_at: Date | null;
  ends_at: Date | null;
  is_current: boolean;
}

const EDITION_COLUMNS = `e.event_key, e.name, e.status, e.starts_at, e.ends_at, e.is_current`;

function toSummary(row: EditionRow): EditionSummary {
  return {
    eventKey: row.event_key,
    name: row.name,
    status: row.status,
    startsAt: row.starts_at?.toISOString() ?? null,
    endsAt: row.ends_at?.toISOString() ?? null,
    isCurrent: row.is_current,
  };
}

const NEWEST_FIRST = "ORDER BY e.starts_at DESC NULLS LAST, e.created_at DESC, e.event_key";

export async function listEditions(db: Queryable = pool): Promise<EditionSummary[]> {
  const { rows } = await db.query<EditionRow>(
    `SELECT ${EDITION_COLUMNS} FROM editions e ${NEWEST_FIRST}`,
  );
  return rows.map(toSummary);
}

/** Someone without a role in the current edition is an applicant, so it is always listed. */
export async function myEditions(userId: number): Promise<MyEditionsResponse> {
  const { rows } = await pool.query<EditionRow>(
    `SELECT ${EDITION_COLUMNS}
       FROM editions e
      WHERE e.is_current
         OR ${GLOBAL_ADMIN_SQL}
         OR (e.status <> 'draft' AND EXISTS (
              SELECT 1 FROM edition_participation p WHERE p.user_id = $1 AND p.event_key = e.event_key))
      ${NEWEST_FIRST}`,
    [userId],
  );
  const editions = rows.map(toSummary);
  const current = editions.find((edition) => edition.isCurrent)?.eventKey ?? "default";
  return { current, editions };
}

async function lockEdition(client: pg.PoolClient, eventKey: string): Promise<EditionRow> {
  const { rows } = await client.query<EditionRow>(
    `SELECT ${EDITION_COLUMNS} FROM editions e WHERE e.event_key = $1 FOR UPDATE`,
    [eventKey],
  );
  const row = rows[0];
  if (!row) throw new NotFoundError("Edition not found", { edition: eventKey });
  return row;
}

async function readEdition(client: Queryable, eventKey: string): Promise<EditionSummary> {
  const { rows } = await client.query<EditionRow>(
    `SELECT ${EDITION_COLUMNS} FROM editions e WHERE e.event_key = $1`,
    [eventKey],
  );
  return toSummary(rows[0] as EditionRow);
}

function announce(edition: EditionSummary): Promise<void> {
  // Capabilities and read-only state change for everyone viewing it.
  return afterCommit(`announce edition ${edition.eventKey}`, () =>
    Promise.all([
      broadcast(SSE_TOPICS.IDENTITY, EVENTS.EDITION_CHANGED, {
        eventKey: edition.eventKey,
        status: edition.status,
      }),
      broadcast(SSE_TOPICS.IDENTITY, EVENTS.DOMAIN_CHANGED, {}),
    ]),
  );
}

export interface EditionInput {
  eventKey: string;
  name: string;
  startsAt?: string | null;
  endsAt?: string | null;
}

function assertWindow(startsAt: Date | string | null, endsAt: Date | string | null): void {
  if (startsAt !== null && endsAt !== null && new Date(endsAt) <= new Date(startsAt)) {
    throw new BadRequestError("endsAt must be after startsAt");
  }
}

/**
 * H45: rules a new edition copies from the current one. What describes a single event (dates, venue,
 * Wi-Fi, tagline, texts on the pass, onboarding) starts empty.
 */
const COPIED_RULES = `timezone, tv_language, pass_field_labels, pass_field_visibility,
  presence_certainty_window_minutes, require_sponsor_shirt_size, require_sponsor_dietary,
  require_staff_shirt_size, require_staff_dietary, shirt_sizes, meal_plan_cutoff_hours,
  helpdesk_event_access_only, project_draft_visibility, project_gallery_audience,
  project_max_team_size, project_github_required`;

async function editionReferenceTables(db: Queryable): Promise<{ table: string; column: string }[]> {
  const { rows } = await db.query<{ table_name: string; column_name: string }>(
    `SELECT format('%I.%I', n.nspname, cls.relname) AS table_name,
            quote_ident(a.attname) AS column_name
       FROM pg_constraint c
       JOIN pg_class cls ON cls.oid = c.conrelid
       JOIN pg_namespace n ON n.oid = cls.relnamespace
       JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      WHERE c.confrelid = 'public.editions'::regclass
        AND c.contype = 'f'
        AND c.confdeltype <> 'c'
        AND c.conrelid <> 'public.event_config'::regclass
      ORDER BY 1`,
  );
  return rows.map((row) => ({ table: row.table_name, column: row.column_name }));
}

export async function listAdminEditions(db: Queryable = pool): Promise<AdminEditionSummary[]> {
  const editions = await listEditions(db);
  const refs = await editionReferenceTables(db);
  const used = new Set<string>();
  if (refs.length > 0 && editions.length > 0) {
    const union = refs
      .map(
        (ref) =>
          `SELECT DISTINCT ${ref.column} AS event_key FROM ${ref.table} WHERE ${ref.column} IS NOT NULL`,
      )
      .join(" UNION ");
    const { rows } = await db.query<{ event_key: string }>(union);
    for (const row of rows) used.add(row.event_key);
  }
  return editions.map((edition) => ({
    ...edition,
    deletable: !edition.isCurrent && !used.has(edition.eventKey),
  }));
}

/** False when the key is taken. */
async function insertDraftEdition(client: pg.PoolClient, input: EditionInput): Promise<boolean> {
  const { rowCount } = await client.query(
    `INSERT INTO editions (event_key, name, starts_at, ends_at, status, ${COPIED_RULES})
     SELECT $1, $2, $3, $4, 'draft', ${COPIED_RULES} FROM editions WHERE is_current
     ON CONFLICT (event_key) DO NOTHING`,
    [input.eventKey, input.name.trim(), input.startsAt ?? null, input.endsAt ?? null],
  );
  if (rowCount !== 1) return false;
  // Copy non-date operational rules from the current edition. Judging dates, Wallet overrides/artwork
  // and sponsor FAQ start empty/default for the new edition.
  await client.query(
    `UPDATE queue_settings dst
        SET handoff_buffer_minutes = src.handoff_buffer_minutes,
            pre_call_notification_eta_minutes = src.pre_call_notification_eta_minutes,
            requeue_prompt_default = src.requeue_prompt_default,
            called_too_long_threshold_minutes = src.called_too_long_threshold_minutes
       FROM queue_settings src
       JOIN editions cur ON cur.event_key = src.event_key AND cur.is_current
      WHERE dst.event_key = $1`,
    [input.eventKey],
  );
  await client.query(
    `UPDATE certificate_settings dst
        SET min_hours = src.min_hours,
            min_review_hours = src.min_review_hours,
            award_hours = src.award_hours,
            issuer_name = src.issuer_name,
            issuer_tax_id = src.issuer_tax_id
       FROM certificate_settings src
       JOIN editions cur ON cur.event_key = src.event_key AND cur.is_current
      WHERE dst.event_key = $1`,
    [input.eventKey],
  );
  await client.query(
    `UPDATE live_activity_settings dst
        SET max_concurrent = src.max_concurrent,
            lead_minutes = src.lead_minutes,
            deadline_lead_minutes = src.deadline_lead_minutes,
            deadline_closing_minutes = src.deadline_closing_minutes,
            accreditation_lead_minutes = src.accreditation_lead_minutes,
            accreditation_tail_minutes = src.accreditation_tail_minutes
       FROM live_activity_settings src
       JOIN editions cur ON cur.event_key = src.event_key AND cur.is_current
      WHERE dst.event_key = $1`,
    [input.eventKey],
  );
  await client.query(
    `UPDATE notification_automation_settings dst
        SET schedule_reminders_enabled = src.schedule_reminders_enabled,
            schedule_reminder_lead_minutes = src.schedule_reminder_lead_minutes
       FROM notification_automation_settings src
       JOIN editions cur ON cur.event_key = src.event_key AND cur.is_current
      WHERE dst.event_key = $1`,
    [input.eventKey],
  );
  return true;
}

export async function createEdition(actorId: number, input: EditionInput): Promise<EditionSummary> {
  assertWindow(input.startsAt ?? null, input.endsAt ?? null);
  const created = await withTransaction(async (client) => {
    if (!(await insertDraftEdition(client, input))) {
      throw new ConflictError("An edition with this key already exists", {
        edition: input.eventKey,
      });
    }
    const edition = await readEdition(client, input.eventKey);
    await audit(client, {
      actorId,
      entityType: "edition",
      entityId: input.eventKey,
      action: "created",
      after: edition,
    });
    return edition;
  });
  await announce(created);
  return created;
}

export interface EditionPatch {
  name?: string;
  startsAt?: string | null;
  endsAt?: string | null;
}

type EventIdentity = Pick<EventSettings, "name" | "event_starts_at" | "event_ends_at">;

async function readEventIdentity(client: pg.PoolClient): Promise<EventIdentity> {
  const { name, event_starts_at, event_ends_at } = await readEventSettings(client, "current");
  return { name, event_starts_at, event_ends_at };
}

export async function updateEdition(
  actorId: number,
  eventKey: string,
  patch: EditionPatch,
): Promise<EditionSummary> {
  const { edition, config } = await withTransaction(async (client) => {
    await lockEventSettings(client);
    const before = await lockEdition(client, eventKey);
    if (before.status === "closed") throw new EditionClosedError(eventKey);
    const identity = before.is_current ? await readEventIdentity(client) : null;
    const startsAt = patch.startsAt !== undefined ? patch.startsAt : before.starts_at;
    const endsAt = patch.endsAt !== undefined ? patch.endsAt : before.ends_at;
    assertWindow(startsAt, endsAt);
    await client.query(
      `UPDATE editions
          SET name = COALESCE($2, name), name_is_placeholder = name_is_placeholder AND $2 IS NULL,
              starts_at = $3, ends_at = $4
        WHERE event_key = $1`,
      [eventKey, patch.name?.trim() ?? null, startsAt, endsAt],
    );
    let config: { before: EventIdentity; after: EventIdentity } | null = null;
    if (identity) {
      config = { before: identity, after: await readEventIdentity(client) };
      await audit(client, {
        actorId,
        entityType: "event_config",
        entityId: 1,
        action: "updated",
        changedFields: Object.keys(patch).map(
          (key) =>
            ({ name: "name", startsAt: "eventStartsAt", endsAt: "eventEndsAt" })[key] as string,
        ),
        before: config.before,
        after: config.after,
      });
    }
    const after = await readEdition(client, eventKey);
    await audit(client, {
      actorId,
      entityType: "edition",
      entityId: eventKey,
      action: "updated",
      changedFields: Object.keys(patch),
      before: toSummary(before),
      after,
    });
    return { edition: after, config };
  });
  if (config) await propagateCurrentSettings(config.before, config.after);
  return edition;
}

/** Wallet passes, Live Activities, and the cached public event and TV data. */
async function propagateCurrentSettings(before: object, after: object): Promise<void> {
  await propagateEventConfigChange(before, after);
  await broadcast(SSE_TOPICS.CONTENT, EVENTS.DOMAIN_CHANGED, {});
}

/** Idempotent. Also used by the legacy `eventKey` field of PUT /api/event. */
export async function activateEditionInTransaction(
  client: pg.PoolClient,
  actorId: number | null,
  eventKey: string,
): Promise<{ edition: EditionSummary; previous: EventSettings; changed: boolean }> {
  // Re-entrant per transaction: PUT /api/event already holds it.
  await lockEventSettings(client);
  const target = await lockEdition(client, eventKey);
  if (target.status === "closed") {
    throw new ConflictError("Reopen this edition before making it the current one", {
      edition: eventKey,
    });
  }
  const previous = await readEventSettings(client, "current");
  if (target.is_current && target.status === "active") {
    return { edition: toSummary(target), previous, changed: false };
  }
  if (!target.is_current) {
    // H42: the Wi-Fi password is a credential, so it is not kept once the event is over.
    await client.query(
      "UPDATE editions SET is_current = false, wifi_password = NULL WHERE is_current",
    );
    // The previous edition's pending pre-event email belongs to that event.
    await cancelPendingEventReminder(client, actorId);
  }
  await client.query(
    "UPDATE editions SET status = 'active', is_current = true WHERE event_key = $1",
    [eventKey],
  );
  const edition = await readEdition(client, eventKey);
  await audit(client, {
    actorId,
    entityType: "edition",
    entityId: eventKey,
    action: "activated",
    before: { current: previous.event_key, status: target.status },
    after: edition,
  });
  return { edition, previous, changed: true };
}

export async function activateEdition(actorId: number, eventKey: string): Promise<EditionSummary> {
  const { edition, previous, changed, settings } = await withTransaction(async (client) => ({
    ...(await activateEditionInTransaction(client, actorId, eventKey)),
    settings: await readEventSettings(client, "current"),
  }));
  if (changed) {
    await announce(edition);
    await propagateCurrentSettings(previous, settings);
  }
  return edition;
}

export interface ClosingEffects {
  projectsNotSubmitted: number;
  queueEntriesCancelled: number;
  judgingSessionsEnded: number;
  roomsPaused: number;
  helpRequestsCancelled: number;
  helpWindowsClosed: number;
  helperAvailabilityClosed: number;
  announcementNotificationsCancelled: number;
  eventRemindersCancelled: number;
}

/**
 * Effects run before the status flips, so the edition write guard still allows them. None of them
 * enqueues a notification. Idempotent.
 */
export async function closeEdition(
  actorId: number,
  eventKey: string,
): Promise<{ edition: EditionSummary; effects: ClosingEffects | null }> {
  const result = await withTransaction(async (client) => {
    await lockEventSettings(client);
    const target = await lockEdition(client, eventKey);
    if (target.status === "closed")
      return { edition: toSummary(target), effects: null, touched: null };
    if (target.status === "draft") {
      throw new ConflictError("A draft edition has nothing to close", { edition: eventKey });
    }
    const { effects, touched } = await applyClosingEffects(client, actorId, eventKey);
    effects.eventRemindersCancelled = target.is_current
      ? await cancelPendingEventReminder(client, actorId)
      : 0;
    await client.query(
      "UPDATE editions SET status = 'closed', closed_at = now() WHERE event_key = $1",
      [eventKey],
    );
    const edition = await readEdition(client, eventKey);
    await audit(client, {
      actorId,
      entityType: "edition",
      entityId: eventKey,
      action: "closed",
      before: { status: target.status },
      after: { ...edition, effects },
    });
    return { edition, effects, touched };
  });
  if (result.touched) await announceClosingEffects(result.touched);
  if (result.effects) {
    // H19/H38
    await requestLiveActivitySync();
    await announce(result.edition);
  }
  return { edition: result.edition, effects: result.effects };
}

interface ClosingTouched {
  entryIds: number[];
  roomIds: number[];
  requests: { id: number; userIds: number[] }[];
}

/** H29-H40, H64-H66: realtime only, after commit; no participant notification is sent. */
async function announceClosingEffects(touched: ClosingTouched): Promise<void> {
  await afterCommit("edition close broadcasts", async () => {
    if (touched.entryIds.length > 0) {
      const [markers, { rows: entries }] = await Promise.all([
        queueEntryFixtureMarkers(pool, touched.entryIds),
        pool.query<QueueEntryRow>("SELECT * FROM queue_entries WHERE id = ANY($1::int[])", [
          touched.entryIds,
        ]),
      ]);
      await Promise.all(
        entries.map((entry) =>
          broadcastQueueEventWithMarker(
            markers.get(Number(entry.id)) ?? null,
            EVENTS.QUEUE_ENTRY_CHANGED,
            entry,
          ),
        ),
      );
    }
    if (touched.roomIds.length > 0) {
      const markers = await queueRoomFixtureMarkers(pool, touched.roomIds);
      await Promise.all(
        touched.roomIds.map((roomId) =>
          broadcastQueueEventWithMarker(markers.get(roomId) ?? null, EVENTS.QUEUE_ROOM_CHANGED, {
            roomId,
            isPaused: true,
          }),
        ),
      );
    }
    await Promise.all(
      touched.requests.flatMap((request) =>
        request.userIds.map((userId) =>
          broadcast(`${SSE_TOPICS.USER_PREFIX}${userId}`, EVENTS.HELPDESK_REQUEST_CHANGED, {
            requestId: request.id,
            status: "cancelled",
          }),
        ),
      ),
    );
  });
}

// H29-H40
async function cancelPendingQueue(client: pg.PoolClient, actorId: number, eventKey: string) {
  const queue = await client.query<{ id: number; previous: string }>(
    `WITH pending AS (
       SELECT id, status::text AS previous FROM queue_entries
        WHERE event_key = $1
          AND status IN ('waiting', 'called', 'returned_to_queue', 'in_room', 'presenting')
        ORDER BY id
        FOR UPDATE
     ), updated AS (
       UPDATE queue_entries qe
          SET status = 'cancelled', assigned_room_id = NULL, called_at = NULL, precalled_at = NULL
         FROM pending p WHERE qe.id = p.id
       RETURNING qe.id
     )
     SELECT p.id, p.previous FROM pending p JOIN updated u ON u.id = p.id`,
    [eventKey],
  );
  if (queue.rows.length > 0) {
    await client.query(
      `INSERT INTO queue_history (queue_entry_id, actor_id, previous_status, new_status, action, reason)
       SELECT id, $2, previous, 'cancelled', 'edition_close', 'Edition closed'
         FROM unnest($1::int[], $3::text[]) AS t(id, previous)`,
      [queue.rows.map((row) => row.id), actorId, queue.rows.map((row) => row.previous)],
    );
  }
  return queue.rows;
}

// H64-H66
async function cancelOpenHelpRequests(client: pg.PoolClient, eventKey: string) {
  const requests = await client.query<{
    id: number;
    requester_id: number | null;
    claimed_by: number | null;
  }>(
    `UPDATE help_requests SET status = 'cancelled', cancelled_at = now()
      WHERE event_key = $1 AND status IN ('open', 'claimed')
      RETURNING id, requester_id, claimed_by`,
    [eventKey],
  );
  const requestIds = requests.rows.map((row) => Number(row.id));
  if (requestIds.length === 0) return { requests, recipients: [] };
  const { rows: recipients } = await client.query<{ request_id: number; user_id: number }>(
    "SELECT request_id, user_id FROM help_request_recipients WHERE request_id = ANY($1::int[])",
    [requestIds],
  );
  return { requests, recipients };
}

async function endWindowsAndDropFuture(
  client: pg.PoolClient,
  table: "helpdesk_open_windows" | "helper_availability",
  eventKey: string,
): Promise<number> {
  const ended = await client.query(
    `UPDATE ${table} SET ends_at = now()
      WHERE event_key = $1 AND starts_at < now() AND ends_at > now()`,
    [eventKey],
  );
  const dropped = await client.query(
    `DELETE FROM ${table} WHERE event_key = $1 AND starts_at >= now()`,
    [eventKey],
  );
  return (ended.rowCount ?? 0) + (dropped.rowCount ?? 0);
}

function touchedHelpRequests(
  requests: { id: number; requester_id: number | null; claimed_by: number | null }[],
  recipients: { request_id: number; user_id: number }[],
): ClosingTouched["requests"] {
  return requests.map((row) => ({
    id: Number(row.id),
    userIds: [
      ...new Set(
        [
          row.requester_id,
          row.claimed_by,
          ...recipients
            .filter((r) => Number(r.request_id) === Number(row.id))
            .map((r) => r.user_id),
        ]
          .filter((id): id is number => id != null)
          .map(Number),
      ),
    ],
  }));
}

async function applyClosingEffects(
  client: pg.PoolClient,
  actorId: number,
  eventKey: string,
): Promise<{ effects: ClosingEffects; touched: ClosingTouched }> {
  // H20
  const projects = await client.query(
    `UPDATE repos SET submission_status = 'not_submitted'
      WHERE event_key = $1 AND submission_status = 'draft'`,
    [eventKey],
  );
  // Rooms before entries, the order call_next locks them in (H29).
  const rooms = await client.query(
    `UPDATE rooms SET is_paused = true WHERE event_key = $1 AND NOT is_paused RETURNING id`,
    [eventKey],
  );
  const queueRows = await cancelPendingQueue(client, actorId, eventKey);
  const sessions = await client.query(
    `UPDATE judging_session js SET ended_at = now()
       FROM queue_entries qe
      WHERE qe.id = js.queue_entry_id AND qe.event_key = $1 AND js.ended_at IS NULL`,
    [eventKey],
  );
  await client.query(
    `DELETE FROM judging_field_leases l USING queue_entries qe
      WHERE qe.id = l.queue_entry_id AND qe.event_key = $1`,
    [eventKey],
  );
  const { requests, recipients } = await cancelOpenHelpRequests(client, eventKey);
  // H62/H67
  const helpWindowsClosed = await endWindowsAndDropFuture(
    client,
    "helpdesk_open_windows",
    eventKey,
  );
  const helperAvailabilityClosed = await endWindowsAndDropFuture(
    client,
    "helper_availability",
    eventKey,
  );
  // H50: unsent scheduled announcements never go out, even after a reopen.
  const announcements = await client.query(
    `UPDATE announcements SET notify_users = false
      WHERE event_key = $1 AND notify_users AND fanned_out_at IS NULL`,
    [eventKey],
  );
  const touched: ClosingTouched = {
    entryIds: queueRows.map((row) => Number(row.id)),
    roomIds: rooms.rows.map((row) => Number(row.id)),
    requests: touchedHelpRequests(requests.rows, recipients),
  };
  const effects: ClosingEffects = {
    projectsNotSubmitted: projects.rowCount ?? 0,
    queueEntriesCancelled: queueRows.length,
    judgingSessionsEnded: sessions.rowCount ?? 0,
    roomsPaused: rooms.rowCount ?? 0,
    helpRequestsCancelled: requests.rowCount ?? 0,
    helpWindowsClosed,
    helperAvailabilityClosed,
    announcementNotificationsCancelled: announcements.rowCount ?? 0,
    eventRemindersCancelled: 0,
  };
  return { effects, touched };
}

/** Final states of queues, submissions and help requests stay, and nothing is re-notified. */
export async function reopenEdition(actorId: number, eventKey: string): Promise<EditionSummary> {
  const result = await withTransaction(async (client) => {
    await lockEventSettings(client);
    const target = await lockEdition(client, eventKey);
    if (target.status !== "closed") return { edition: toSummary(target), changed: false };
    await client.query(
      "UPDATE editions SET status = 'active', closed_at = NULL WHERE event_key = $1",
      [eventKey],
    );
    const edition = await readEdition(client, eventKey);
    await audit(client, {
      actorId,
      entityType: "edition",
      entityId: eventKey,
      action: "reopened",
      before: { status: "closed" },
      after: edition,
    });
    return { edition, changed: true };
  });
  if (result.changed) await announce(result.edition);
  return result.edition;
}

/** Deletes a non-current edition that has no data in any edition-scoped table (#2079, H53). */
export async function deleteEdition(
  actorId: number,
  eventKey: string,
): Promise<{ deleted: true; eventKey: string }> {
  const deleted = await withTransaction(async (client) => {
    await lockEventSettings(client);
    const target = await lockEdition(client, eventKey);
    if (target.is_current) {
      throw new ConflictError("The current edition cannot be deleted", { edition: eventKey });
    }
    const refs = await editionReferenceTables(client);
    if (refs.length > 0) {
      const union = refs
        .map(
          (ref) =>
            `SELECT '${ref.table}' AS table_name WHERE EXISTS (SELECT 1 FROM ${ref.table} WHERE ${ref.column} = $1)`,
        )
        .join(" UNION ALL ");
      const { rows } = await client.query<{ table_name: string }>(union, [eventKey]);
      if (rows.length > 0) {
        throw new ConflictError("Only unused editions can be deleted", {
          edition: eventKey,
          tables: rows.map((row) => row.table_name),
        });
      }
    }
    try {
      await client.query("DELETE FROM editions WHERE event_key = $1", [eventKey]);
    } catch (err) {
      if ((err as { code?: string })?.code === "23503") {
        throw new ConflictError("Only unused editions can be deleted", { edition: eventKey });
      }
      throw err;
    }
    await audit(client, {
      actorId,
      entityType: "edition",
      entityId: eventKey,
      action: "deleted",
      before: toSummary(target),
    });
    return toSummary(target);
  });
  await announce(deleted);
  return { deleted: true, eventKey };
}

/**
 * The first rename of the legacy 'default' key adopts it, cascading to every edition-scoped row.
 * Any later key change opens another edition and leaves the previous one intact.
 */
export async function changeCurrentEditionKey(
  client: pg.PoolClient,
  actorId: number | null,
  currentKey: string,
  nextKey: string,
): Promise<void> {
  if (currentKey === nextKey) return;
  if (currentKey === "default") {
    const taken = await client.query("SELECT 1 FROM editions WHERE event_key = $1", [nextKey]);
    if (taken.rowCount === 0) {
      await client.query("UPDATE editions SET event_key = $1 WHERE event_key = 'default'", [
        nextKey,
      ]);
      await audit(client, {
        actorId,
        entityType: "edition",
        entityId: nextKey,
        action: "adopted",
        before: { eventKey: "default" },
        after: { eventKey: nextKey },
      });
      return;
    }
  }
  await insertDraftEdition(client, { eventKey: nextKey, name: nextKey });
  await activateEditionInTransaction(client, actorId, nextKey);
}
