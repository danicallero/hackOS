import type pg from "pg";

import { auditMany } from "../../lib/audit.js";

import { scannerCredentialDigest } from "../../lib/credential-tombstones.js";

import {
  DEFAULT_SUSPICIOUS_GAP_MS,
  guaranteedPresenceMs,
  type PresenceEvent,
} from "../../lib/estimate.js";

import { HELP_CHECKPOINTS_SQL } from "../../lib/help-checkpoints.js";

import { queueEntryFixtureMarkers } from "../queue/broadcast.js";

import { REPO_MEMBER_RELATION_SQL } from "../queue/membership.js";

import type { DeletedQueueEntryNotification } from "../queue/notify.js";

import { deleteAuthoredCampaigns } from "./artifacts.js";
import { detachFromAuditLog } from "./audit-trace.js";

import type { RunAccountRemovalOptions, UserRemovalRow } from "./types.js";

/** H24: the same signals as `loadEvents` in `logistics/presence.ts`, for every edition. */
async function presenceSignals(
  client: pg.PoolClient,
  userId: number,
): Promise<(PresenceEvent & { eventKey: string | null })[]> {
  const { rows } = await client.query<{
    event_key: string | null;
    t: string;
    kind: PresenceEvent["kind"];
  }>(
    `SELECT event_key, extract(epoch FROM scanned_at) * 1000 AS t, kind
       FROM time_logs WHERE user_id = $1 AND kind IN ('in', 'out')
       UNION ALL
     SELECT a.event_key, extract(epoch FROM al.logged_at) * 1000 AS t, 'activity' AS kind
       FROM activity_logs al LEFT JOIN activities a ON a.id = al.activity_id
      WHERE al.user_id = $1
       UNION ALL
     SELECT hc.event_key, extract(epoch FROM hc.resolved_at) * 1000 AS t, 'help' AS kind
       FROM (${HELP_CHECKPOINTS_SQL}) hc WHERE hc.user_id = $1`,
    [userId],
  );
  return rows.map((row) => ({ eventKey: row.event_key, t: Number(row.t), kind: row.kind }));
}

export async function guaranteedMinutesAtRemoval(
  client: pg.PoolClient,
  userId: number,
  eventKey: string | null = null,
): Promise<number> {
  const signals = await presenceSignals(client, userId);
  const events = signals.filter((signal) => eventKey === null || signal.eventKey === eventKey);
  const { rows: eventRows } = await client.query<{ gap: number }>(
    `SELECT presence_certainty_window_minutes AS gap FROM editions WHERE is_current`,
  );
  const { rows: nowRows } = await client.query<{ now: Date }>(`SELECT clock_timestamp() AS now`);
  const cutoff = nowRows[0]?.now.getTime() ?? Date.now();
  const gap = Number(eventRows[0]?.gap ?? DEFAULT_SUSPICIOUS_GAP_MS / 60_000) * 60_000;
  return Math.floor(guaranteedPresenceMs(events, cutoff, { suspiciousGapMs: gap }) / 60_000);
}

export async function guaranteedMinutesPerEdition(
  client: pg.PoolClient,
  userId: number,
): Promise<{ eventKey: string; minutes: number }[]> {
  const { rows } = await client.query<{ event_key: string; gap: number }>(
    `SELECT event_key, presence_certainty_window_minutes AS gap FROM editions
      WHERE event_key IN (
        SELECT event_key FROM edition_participation WHERE user_id = $1
        UNION SELECT event_key FROM time_logs WHERE user_id = $1
        UNION SELECT event_key FROM check_in_logs WHERE user_id = $1)
      ORDER BY event_key`,
    [userId],
  );
  if (rows.length === 0) return [];
  const signals = await presenceSignals(client, userId);
  const { rows: clock } = await client.query<{ now: Date }>("SELECT clock_timestamp() AS now");
  const cutoff = clock[0]?.now.getTime() ?? Date.now();
  return rows.map(({ event_key, gap }) => ({
    eventKey: event_key,
    minutes: Math.floor(
      guaranteedPresenceMs(
        signals.filter((signal) => signal.eventKey === event_key),
        cutoff,
        { suspiciousGapMs: gap * 60_000 },
      ) / 60_000,
    ),
  }));
}

async function deleteOrphanedProjects(
  client: pg.PoolClient,
  repoIds: number[],
): Promise<DeletedQueueEntryNotification[]> {
  if (repoIds.length === 0) return [];
  const { rows } = await client.query<{ id: number }>(
    `SELECT r.id
       FROM repos r
      WHERE r.id = ANY($1::int[])
        AND NOT EXISTS (
          SELECT 1
            FROM (${REPO_MEMBER_RELATION_SQL}) remaining_members
           WHERE remaining_members.repo_id = r.id
        )`,
    [repoIds],
  );
  const orphanIds = rows.map((row) => row.id);
  if (orphanIds.length === 0) return [];
  const { rows: queueRows } = await client.query<{
    id: number;
    challenge_id: number;
    repo_id: number;
  }>(
    `SELECT id, challenge_id, repo_id
       FROM queue_entries
      WHERE repo_id = ANY($1::int[])
      ORDER BY id
      FOR UPDATE`,
    [orphanIds],
  );
  const queueIds = queueRows.map((row) => row.id);
  const deletedQueueEntries: DeletedQueueEntryNotification[] = [];
  const entryMarkers = await queueEntryFixtureMarkers(
    client,
    queueRows.map((row) => Number(row.id)),
  );
  for (const row of queueRows) {
    const fixtureMarker = entryMarkers.get(Number(row.id)) ?? null;
    deletedQueueEntries.push({
      id: Number(row.id),
      challengeId: Number(row.challenge_id),
      repoId: Number(row.repo_id),
      fixtureMarker,
    });
  }
  if (queueIds.length > 0) {
    await client.query(`DELETE FROM attempt_review_versions WHERE attempt_id = ANY($1::int[])`, [
      queueIds,
    ]);
    await client.query(`DELETE FROM attempt_review WHERE attempt_id = ANY($1::int[])`, [queueIds]);
    await client.query(`DELETE FROM judging_session WHERE queue_entry_id = ANY($1::int[])`, [
      queueIds,
    ]);
    await client.query(`DELETE FROM queue_history WHERE queue_entry_id = ANY($1::int[])`, [
      queueIds,
    ]);
    await client.query(`DELETE FROM queue_entries WHERE id = ANY($1::int[])`, [queueIds]);
  }
  await client.query(`DELETE FROM challenge_winners WHERE repo_id = ANY($1::int[])`, [orphanIds]);
  await client.query(`DELETE FROM submissions WHERE repo_id = ANY($1::int[])`, [orphanIds]);
  await client.query(`DELETE FROM repos WHERE id = ANY($1::int[])`, [orphanIds]);
  return deletedQueueEntries;
}

/**
 * An offline scanner can replay an old credential arbitrarily late, so it is denied forever
 * rather than reassigned. No user FK.
 */
interface CredentialInEdition {
  value: string;
  eventKey: string;
}

async function addScannerTombstones(
  client: pg.PoolClient,
  badges: CredentialInEdition[],
  tickets: CredentialInEdition[],
): Promise<void> {
  // Per edition, so the same code used by someone else in another edition is not blocked (H8,
  // H54).
  if (badges.length > 0) {
    await client.query(
      `INSERT INTO scanner_revoked_badges (credential_digest, event_key, revoked_at)
       SELECT digest, event_key, clock_timestamp()
         FROM unnest($1::text[], $2::text[]) AS badge_values(digest, event_key)
       ON CONFLICT (credential_digest, event_key) DO UPDATE
         SET revoked_at = EXCLUDED.revoked_at`,
      [
        badges.map((badge) => scannerCredentialDigest("badge", badge.value)),
        badges.map((badge) => badge.eventKey),
      ],
    );
  }
  if (tickets.length > 0) {
    await client.query(
      `INSERT INTO scanner_revoked_tickets (credential_digest, event_key, revoked_at)
       SELECT digest, event_key, clock_timestamp()
         FROM unnest($1::text[], $2::text[]) AS ticket_values(digest, event_key)
       ON CONFLICT (credential_digest, event_key) DO UPDATE
         SET revoked_at = EXCLUDED.revoked_at`,
      [
        tickets.map((ticket) => scannerCredentialDigest("ticket", ticket.value)),
        tickets.map((ticket) => ticket.eventKey),
      ],
    );
  }
}

/** Runs after the anonymous subject is written: raw presence rows are needed for its aggregate. */
export async function scrubRelationships(
  client: pg.PoolClient,
  user: UserRemovalRow,
  preserveIdempotency?: RunAccountRemovalOptions["preserveIdempotency"],
  deletedQueueEntries?: DeletedQueueEntryNotification[],
): Promise<void> {
  const userId = user.id;
  const { rows: historicalEmailRows } = await client.query<{ email: string }>(
    `SELECT email FROM user_email_history WHERE user_id = $1`,
    [userId],
  );
  const emails = [
    ...new Set(
      [user.email, ...historicalEmailRows.map((row) => row.email)].filter(
        (value): value is string => Boolean(value),
      ),
    ),
  ];
  const { rows: badgeHistoryRows } = await client.query<{ badge_id: string; event_key: string }>(
    `SELECT badge_id, event_key FROM badge_id_history WHERE user_id = $1`,
    [userId],
  );
  const badgeCredentials = new Map<string, CredentialInEdition>();
  const addBadge = (value: string | null, eventKey: string | null) => {
    if (!value || !eventKey) return;
    badgeCredentials.set(`${eventKey}\u0000${value}`, { value, eventKey });
  };
  addBadge(user.badge_id, user.badge_event_key);
  for (const row of badgeHistoryRows) addBadge(row.badge_id, row.event_key);
  const badgeIds = [...new Set([...badgeCredentials.values()].map((badge) => badge.value))];
  const { rows: ticketRows } = await client.query<{ token: string; event_key: string }>(
    `SELECT token, event_key FROM tickets WHERE user_id = $1`,
    [userId],
  );
  await addScannerTombstones(
    client,
    [...badgeCredentials.values()],
    ticketRows.map((row) => ({ value: row.token, eventKey: row.event_key })),
  );
  await client.query(`DELETE FROM badge_id_history WHERE user_id = $1`, [userId]);

  const { rows: responseRows } = await client.query<{ id: number }>(
    `SELECT id FROM application_responses WHERE user_id = $1`,
    [userId],
  );
  const responseIds = responseRows.map((row) => row.id);
  if (responseIds.length > 0) {
    await client.query(`DELETE FROM applicant_reviews WHERE response_id = ANY($1::int[])`, [
      responseIds,
    ]);
    await client.query(`DELETE FROM application_responses WHERE id = ANY($1::int[])`, [
      responseIds,
    ]);
  }

  const { rows: membershipRows } = await client.query<{ repo_id: number }>(
    `SELECT repo_id FROM submissions WHERE user_id = $1

     ORDER BY repo_id`,
    [userId],
  );
  const repoIds = membershipRows.map((row) => row.repo_id);
  const submissionAuditEntityIds = repoIds.map((repoId) => `${repoId}:${userId}`);
  const { rows: scheduleOwnerRows } = await client.query<{
    id: number;
    schedule_id: number;
  }>(`SELECT id, schedule_id FROM schedule_owners WHERE user_id = $1`, [userId]);
  const scheduleOwnerAuditEntityIds = scheduleOwnerRows.map(
    (row) => `${row.schedule_id}:${row.id}`,
  );
  // #934: a fixture reset keeps the users row, so no cascade removes it.
  await client.query(`DELETE FROM user_public_profiles WHERE user_id = $1`, [userId]);
  // H61-H66: claims held by the person reopen so the requester can still be helped.
  await client.query(`DELETE FROM help_request_recipients WHERE user_id = $1`, [userId]);
  await client.query(`DELETE FROM helper_profiles WHERE user_id = $1`, [userId]);
  await client.query(
    `UPDATE help_requests
        SET status = CASE WHEN status IN ('open', 'claimed') THEN 'cancelled' ELSE status END,
            cancelled_at = CASE WHEN status IN ('open', 'claimed') THEN now() ELSE cancelled_at END,
            description = '',
            location = '',
            requester_id = NULL
      WHERE requester_id = $1`,
    [userId],
  );
  await client.query(
    `UPDATE help_requests
        SET status = 'open', claimed_by = NULL, claimed_at = NULL,
            meeting_mode = NULL, meeting_location = NULL
      WHERE claimed_by = $1 AND status = 'claimed'`,
    [userId],
  );
  await client.query(`UPDATE help_requests SET claimed_by = NULL WHERE claimed_by = $1`, [userId]);
  await client.query(`UPDATE help_topics SET proposed_by = NULL WHERE proposed_by = $1`, [userId]);
  await client.query(`DELETE FROM diary_entries WHERE owner_id = $1 OR target_user_id = $1`, [
    userId,
  ]);
  // H18: staff read reported content live, so reports would keep the identity.
  await client.query(`DELETE FROM content_reports WHERE reporter_id = $1 OR target_user_id = $1`, [
    userId,
  ]);
  // #1083: deleted codes must verify as nonexistent.
  await client.query(`DELETE FROM certificate_approvals WHERE user_id = $1`, [userId]);
  await client.query(`DELETE FROM attendance_certificates WHERE user_id = $1`, [userId]);
  await client.query(`DELETE FROM project_files WHERE uploaded_by=$1`, [userId]);
  await client.query(`DELETE FROM submissions WHERE user_id = $1`, [userId]);
  // The FK becomes NULL on user deletion, which would strand the denormalized details.
  await client.query(
    `DELETE FROM enterprise_invite_link_redemptions
      WHERE user_id = $1`,
    [userId],
  );
  await client.query(
    `DELETE FROM user_invite_link_redemptions
      WHERE user_id = $1`,
    [userId],
  );
  const deletedEntries = await deleteOrphanedProjects(client, repoIds);
  deletedQueueEntries?.push(...deletedEntries);

  await client.query(`DELETE FROM check_in_logs WHERE user_id = $1`, [userId]);
  await client.query(`DELETE FROM time_logs WHERE user_id = $1`, [userId]);
  // H24, H54: other people's records keep existing without staff provenance.
  await client.query(`UPDATE check_in_logs SET staff_id = NULL WHERE staff_id = $1`, [userId]);
  await client.query(`UPDATE time_logs SET scanned_by = NULL WHERE scanned_by = $1`, [userId]);
  await client.query(`DELETE FROM activity_logs WHERE user_id = $1`, [userId]);
  await client.query(`UPDATE activity_logs SET logged_by = NULL WHERE logged_by = $1`, [userId]);

  if (badgeIds.length > 0) {
    await client.query(`DELETE FROM meal_scan_batch_items WHERE badge_id = ANY($1::text[])`, [
      badgeIds,
    ]);
  }
  await client.query(
    `DELETE FROM meal_scan_batch_items
      WHERE coalesce(result::text, '') ILIKE $1
         OR coalesce(error::text, '') ILIKE $1
         OR coalesce(result::text, '') ILIKE ANY($2::text[])
         OR coalesce(error::text, '') ILIKE ANY($2::text[])`,
    [`%"userId":${userId}%`, emails.map((email) => `%${email}%`)],
  );
  await client.query(`UPDATE meal_scan_batches SET submitted_by = NULL WHERE submitted_by = $1`, [
    userId,
  ]);

  await client.query(`UPDATE user_roles SET assigned_by = NULL WHERE assigned_by = $1`, [userId]);
  await client.query(`UPDATE universities SET proposed_by = NULL WHERE proposed_by = $1`, [userId]);
  await client.query(`UPDATE university_degrees SET proposed_by = NULL WHERE proposed_by = $1`, [
    userId,
  ]);
  await client.query(`UPDATE enterprise_invite_links SET created_by = NULL WHERE created_by = $1`, [
    userId,
  ]);
  await client.query(`UPDATE user_invite_links SET created_by = NULL WHERE created_by = $1`, [
    userId,
  ]);
  await client.query(`DELETE FROM application_late_grants WHERE user_id = $1`, [userId]);
  await client.query(`UPDATE application_late_grants SET created_by = NULL WHERE created_by = $1`, [
    userId,
  ]);
  await client.query(
    `UPDATE rooms
        SET queue_assigned_by = NULLIF(queue_assigned_by, $1),
            enterprise_assigned_by = NULLIF(enterprise_assigned_by, $1)
      WHERE $1 IN (queue_assigned_by, enterprise_assigned_by)`,
    [userId],
  );
  await client.query(`UPDATE queue_groups SET created_by = NULL WHERE created_by = $1`, [userId]);
  await client.query(`UPDATE queue_history SET actor_id = NULL WHERE actor_id = $1`, [userId]);
  await client.query(`UPDATE attempt_review_versions SET author_id = NULL WHERE author_id = $1`, [
    userId,
  ]);
  await client.query(`UPDATE judging_session SET judge_id = NULL WHERE judge_id = $1`, [userId]);
  await client.query(`UPDATE food_intolerances SET proposed_by = NULL WHERE proposed_by = $1`, [
    userId,
  ]);
  // Authorship is part of a NOT NULL key, so these reviews are deleted rather than reassigned.
  await client.query(`DELETE FROM applicant_reviews WHERE author_id = $1`, [userId]);
  if (user.is_test_account) {
    // Fixture visibility derives from the author, so delete before detaching it.
    await client.query(`DELETE FROM announcements WHERE author_id = $1`, [userId]);
    await deleteAuthoredCampaigns(client, userId);
  } else {
    await client.query(`UPDATE announcements SET author_id = NULL WHERE author_id = $1`, [userId]);
    await client.query(`UPDATE campaigns SET created_by = NULL WHERE created_by = $1`, [userId]);
  }
  await client.query(`UPDATE campaign_piece_versions SET created_by = NULL WHERE created_by = $1`, [
    userId,
  ]);
  await client.query(`UPDATE campaign_assets SET created_by = NULL WHERE created_by = $1`, [
    userId,
  ]);
  await client.query(`UPDATE campaign_renders SET created_by = NULL WHERE created_by = $1`, [
    userId,
  ]);
  await client.query(
    `UPDATE campaign_deliveries SET created_by = NULLIF(created_by, $1),
            approved_by = NULLIF(approved_by, $1) WHERE created_by = $1 OR approved_by = $1`,
    [userId],
  );
  // Nobody answers for what they scheduled any more, so the worker ends it (#1420).
  await client.query(
    `UPDATE campaign_scheduled_sends SET scheduled_by = NULL WHERE scheduled_by = $1`,
    [userId],
  );
  // Sends before recipients: whoever stops a send locks them in that order.
  await client.query(`UPDATE campaign_sends SET created_by = NULL WHERE created_by = $1`, [userId]);
  await client.query(
    `UPDATE campaign_send_recipients SET user_id = NULL, message_key = NULL,
            provider_message_id = NULL,
            reason = CASE WHEN status = 'waiting' THEN 'account_closed' ELSE reason END,
            status = CASE WHEN status = 'waiting' THEN 'left_out' ELSE status END
      WHERE user_id = $1`,
    [userId],
  );
  await client.query("DELETE FROM discord_accounts WHERE user_id = $1", [userId]);
  // What was given stays without its owner until the worker has taken the role away in Discord. A
  // finished edition gives and takes nothing any more.
  await client.query(
    `DELETE FROM discord_given_roles d USING editions e
      WHERE d.user_id = $1 AND e.event_key = d.event_key
        AND (d.role_id IS NULL OR NOT e.is_current OR e.status = 'closed')`,
    [userId],
  );
  await client.query(
    "UPDATE discord_given_roles SET user_id = NULL, next_try_at = now() WHERE user_id = $1",
    [userId],
  );
  await client.query(`UPDATE campaign_publications SET created_by = NULL WHERE created_by = $1`, [
    userId,
  ]);
  await client.query(
    "UPDATE campaign_publication_corrections SET created_by = NULL WHERE created_by = $1",
    [userId],
  );
  await client.query(`UPDATE sponsor_merch_versions SET editor_id = NULL WHERE editor_id = $1`, [
    userId,
  ]);
  await client.query(`UPDATE challenge_versions SET editor_id = NULL WHERE editor_id = $1`, [
    userId,
  ]);
  await client.query(`UPDATE challenge_winners SET set_by = NULL WHERE set_by = $1`, [userId]);
  // schedule_owners has a CHECK requiring either user_id or free_text_name.
  // A departing account cannot be replaced with its real name, so remove
  // ownership rows for that account and only detach authorship from rows that
  // belong to somebody else (H54).
  await client.query(`DELETE FROM schedule_owners WHERE user_id = $1`, [userId]);
  // H48: a fixture reset keeps the users row, so no cascade runs.
  await client.query(`DELETE FROM schedule_speakers WHERE user_id = $1`, [userId]);
  await client.query(
    `UPDATE sponsor_activities SET speaker_user_ids = array_remove(speaker_user_ids, $1)
      WHERE $1 = ANY(speaker_user_ids)`,
    [userId],
  );
  // Nothing writes these versions any more; erase what earlier releases stored until #2045 drops them.
  await client.query(`UPDATE sponsor_activity_versions SET editor_id = NULL WHERE editor_id = $1`, [
    userId,
  ]);
  await client.query(
    `UPDATE sponsor_activity_versions
        SET snapshot = jsonb_set(snapshot, '{speaker_user_ids}', COALESCE(
              (SELECT jsonb_agg(v) FROM jsonb_array_elements(snapshot->'speaker_user_ids') v
                WHERE v <> to_jsonb($1::int)), '[]'::jsonb))
      WHERE snapshot->'speaker_user_ids' @> to_jsonb($1::int)`,
    [userId],
  );
  await client.query(
    `UPDATE schedule
        SET slot_template = jsonb_set(slot_template, '{content,speakerUserIds}', COALESCE(
              (SELECT jsonb_agg(v)
                 FROM jsonb_array_elements(slot_template->'content'->'speakerUserIds') v
                WHERE v <> to_jsonb($1::int)), '[]'::jsonb))
      WHERE slot_template->'content'->'speakerUserIds' @> to_jsonb($1::int)`,
    [userId],
  );
  await client.query(`UPDATE schedule_owners SET assigned_by = NULL WHERE assigned_by = $1`, [
    userId,
  ]);
  // H54: the URL or full name identifies the person.
  await client.query(
    `DELETE FROM github_repo_links
      WHERE linked_by = $1
         OR repo_id IN (SELECT id FROM repos WHERE created_by = $1)`,
    [userId],
  );
  await client.query(
    `UPDATE repos SET github_url = NULL, created_by = NULL WHERE created_by = $1`,
    [userId],
  );
  await client.query(`UPDATE submissions SET invited_by = NULL WHERE invited_by = $1`, [userId]);
  await client.query(`UPDATE enterprise_judges SET added_by = NULL WHERE added_by = $1`, [userId]);

  await client.query(`DELETE FROM enterprise_judges WHERE user_id = $1`, [userId]);
  await client.query(`DELETE FROM sponsors WHERE user_id = $1`, [userId]);
  for (const table of [
    "announcement_reads",
    "announcement_recipients",
    "notification_preferences",
    "notification_outbox",
  ] as const) {
    await client.query(`DELETE FROM ${table} WHERE user_id = $1`, [userId]);
  }

  await client.query(
    `DELETE FROM wallet_pass_devices
      WHERE pass_id IN (SELECT id FROM wallet_passes WHERE user_id = $1)`,
    [userId],
  );
  await client.query(`DELETE FROM wallet_passes WHERE user_id = $1`, [userId]);
  await client.query(`DELETE FROM wallet_access_tokens WHERE user_id = $1`, [userId]);
  await client.query(`DELETE FROM tickets WHERE user_id = $1`, [userId]);
  const normalizedEmails = emails.map((email) => email.toLowerCase());
  await client.query(
    `DELETE FROM email_verification_tokens
      WHERE user_id = $1 OR lower(email) = ANY($2::text[])`,
    [userId, emails.map((email) => email.toLowerCase())],
  );
  await client.query(
    `DELETE FROM verifications
      WHERE lower(identifier) = ANY($2::text[]) OR identifier = $1::text`,
    [userId, normalizedEmails],
  );

  if (user.is_test_account) {
    // Mark synthetic requests before the subject FK is nulled, or they lose their fixture scope.
    const { rows: syntheticRequestRows } = await client.query<{ id: number }>(
      `SELECT dsr.id
         FROM data_subject_requests dsr
        WHERE dsr.subject_user_id = $1
          AND NOT EXISTS (
            SELECT 1
              FROM audit_log fixture_marker
             WHERE fixture_marker.entity_type = 'data_subject_request'
               AND fixture_marker.entity_id = dsr.id::text
               AND fixture_marker.action = 'fixture_scope_marked'
          )
        FOR UPDATE`,
      [userId],
    );
    await auditMany(
      client,
      syntheticRequestRows.map((request) => ({
        actorId: null,
        entityType: "data_subject_request",
        entityId: request.id,
        action: "fixture_scope_marked",
        source: "system",
        after: { is_test_account: true },
        ip: null,
        userAgent: null,
      })),
    );
  }

  const { rows: completedDeletionRequests } = await client.query<{ id: number }>(
    `UPDATE data_subject_requests
        SET status = 'completed', completed_at = clock_timestamp(), error = NULL,
            subject_user_id = NULL, requested_by = NULL,
            reason = NULL, storage_key = NULL
      WHERE subject_user_id = $1
        AND type = 'deletion'
        AND status = 'processing'
      RETURNING id`,
    [userId],
  );
  await auditMany(
    client,
    completedDeletionRequests.map((request) => ({
      actorId: null,
      entityType: "data_subject_request",
      entityId: request.id,
      action: "deletion_completed",
      source: "system",
      after: { status: "completed" },
      ip: null,
      userAgent: null,
    })),
  );
  await client.query(
    `UPDATE data_subject_requests
        SET subject_user_id = NULL, requested_by = NULL,
            reason = NULL, storage_key = NULL, error = NULL
      WHERE subject_user_id = $1 OR requested_by = $1`,
    [userId],
  );

  // Entries about the person go; no identity bridge is kept. Ids are matched only
  // under user-reference keys: a bare number would hit unrelated rows.
  const idPattern = `"(userId|user_id|subjectUserId|subject_user_id|actorId|actor_id|targetId|target_id|authorId|author_id|judgeId|judge_id|staffId|staff_id|createdBy|created_by|assignedBy|assigned_by|setBy|set_by|linkedBy|linked_by|loggedBy|logged_by|scannedBy|scanned_by|requestedBy|requested_by|submittedBy|submitted_by|referrerUserId|referrer_user_id|directorId|director_id)"[[:space:]]*:[[:space:]]*("${userId}"|${userId})([,}])`;
  const memberIdsPattern = `"memberUserIds"[[:space:]]*:[^]]*(^|[,[])[[:space:]]*"?${userId}"?[[:space:]]*([,]])`;
  // Some producers put identifiers in composite entity ids. Names are not searched: common names
  // would delete unrelated rows.
  const identifiers = [...emails, user.dni].filter((value): value is string => Boolean(value));
  const identityTokens = identifiers.map((value) => `%${value}%`);
  // The database refuses to delete or clean entries without it (H53).
  await client.query(`SELECT set_config('hackos.audit_erasure', 'on', true)`);
  // Nothing a demo account did is worth keeping.
  if (!user.is_test_account) {
    await detachFromAuditLog(client, {
      id: userId,
      name: user.name,
      surname: user.surname,
      identifiers,
    });
  }
  await client.query(
    `WITH removed AS (DELETE FROM audit_log
      WHERE actor_id = $1 OR initiated_by = $1 OR subject_user_id = $1
         OR (
           entity_type = 'application_response'
           AND entity_id = ANY($7::text[])
         )
         OR (
           entity_type = 'submission'
           AND entity_id = ANY($8::text[])
         )
         OR (
           entity_type = 'schedule_owner'
           AND entity_id = ANY($9::text[])
         )
         OR (
           entity_type = ANY($6::text[])
           AND entity_id = $2::text
         )
         OR coalesce(before::text, '') ~ $3
         OR coalesce(after::text, '') ~ $3
         OR coalesce(reason, '') ~ $3
         OR coalesce(before::text, '') ~ $5
         OR coalesce(after::text, '') ~ $5
         OR coalesce(reason, '') ~ $5
         OR coalesce(before::text, '') ILIKE ANY($4::text[])
         OR coalesce(after::text, '') ILIKE ANY($4::text[])
         OR coalesce(reason, '') ILIKE ANY($4::text[])
         OR entity_id ILIKE ANY($4::text[])
       RETURNING id, request_id)
     UPDATE audit_log SET request_id = NULL
       WHERE request_id IN (SELECT request_id FROM removed WHERE request_id IS NOT NULL)
         AND id NOT IN (SELECT id FROM removed)`,
    [
      userId,
      userId,
      idPattern,
      identityTokens,
      memberIdsPattern,
      ["user", "badge", "accreditation", "presence", "meal", "activity"],
      responseIds.map(String),
      submissionAuditEntityIds,
      scheduleOwnerAuditEntityIds,
    ],
  );
  await client.query(`SELECT set_config('hackos.audit_erasure', 'off', true)`);
  await client.query(
    `DELETE FROM idempotency_keys
      WHERE (
        scope ~ ('(^| )u:' || $1::text || '($| )')
        OR scope LIKE ('DELETE /api/users/' || $1::text || ' %')
        OR scope LIKE ('POST /api/users/' || $1::text || '/anonymize %')
        OR coalesce(response_body::text, '') ILIKE ANY($2::text[])
        OR coalesce(response_body::text, '') ~ $3
        OR coalesce(response_body::text, '') ~ $4
        OR ($7::text IS NOT NULL AND jsonb_path_exists(
          response_body, '$.** ? (@.name == $name && @.surname == $surname)',
          jsonb_build_object('name', $7::text, 'surname', $8::text)))
      )
      AND NOT (
        $5::text IS NOT NULL
        AND key = $5
        AND scope = $6
      )`,
    [
      userId,
      identityTokens,
      idPattern,
      memberIdsPattern,
      preserveIdempotency?.key ?? null,
      preserveIdempotency?.completionScope ?? null,
      user.name,
      user.surname,
    ],
  );

  await client.query(`DELETE FROM sessions WHERE user_id = $1`, [userId]);
  await client.query(`DELETE FROM accounts WHERE user_id = $1`, [userId]);
  await client.query(`DELETE FROM push_tokens WHERE user_id = $1`, [userId]);
  await client.query(`DELETE FROM live_activity_devices WHERE user_id = $1`, [userId]);
  await client.query(`DELETE FROM live_activity_kind_opt_outs WHERE user_id = $1`, [userId]);
  await client.query(`DELETE FROM live_activity_kind_orders WHERE user_id = $1`, [userId]);
}
