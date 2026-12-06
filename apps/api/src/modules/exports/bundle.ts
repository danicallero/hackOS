import { pool, type Queryable } from "../../db/pool.js";
import { createAuthorizationContext, getEffectiveCapabilities } from "../../lib/capabilities.js";
import { NotFoundError } from "../../lib/errors.js";
import { photoContentType } from "../../lib/profile-files.js";

/**
 * H54 personal-data export bundle. Every query is explicitly scoped to
 * `subjectUserId` — never a bulk table dump — and deliberately excludes rows
 * reachable only because the subject acted AS STAFF on someone else's data
 * (queue_history.actor_id, applicant_reviews.author_id on other users'
 * responses, judging_session.judge_id, attempt_review_versions.author_id,
 * check_in_logs.staff_id / time_logs.scanned_by / activity_logs.logged_by
 * when the subject is the scanner, not the scanned). Read-only point-in-time
 * snapshot. Callers that need a race-free snapshot pass a transaction client.
 */
export async function buildExportBundle(
  subjectUserId: number,
  db: Queryable = pool,
): Promise<Record<string, unknown>> {
  const { rows: userRows } = await db.query(
    `SELECT * FROM users
      WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
        AND is_test_account = false
      FOR SHARE`,
    [subjectUserId],
  );
  const user = userRows[0];
  if (!user) throw new NotFoundError("User not found", { userId: subjectUserId });

  // Keep these reads sequential. The worker passes a single PoolClient while
  // holding the user share lock; Promise.all on that client can interleave
  // protocol operations and defeats the transaction's simple lock model.
  const roles = (
    await db.query(
      `SELECT r.id, r.name FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id
        WHERE ur.user_id = $1 ORDER BY r.position DESC`,
      [subjectUserId],
    )
  ).rows;
  const capabilities = [
    ...(await getEffectiveCapabilities(createAuthorizationContext(subjectUserId, db))),
  ];
  const applications = (
    await db.query(
      `SELECT ar.id, ar.application_id, a.name AS application_name,
              (SELECT r.name
                 FROM application_grants_roles agr
                 JOIN roles r ON r.id = agr.role_id AND r.deleted_at IS NULL
                WHERE agr.application_id = a.id
                ORDER BY r.position DESC
                LIMIT 1) AS application_granted_role_name,
              ar.status, ar.responses, ar.submitted_at, ar.confirmed_at, ar.declined_at,
              (SELECT jsonb_agg(jsonb_build_object('authorId', rv.author_id, 'score', rv.score, 'notes', rv.notes))
                 FROM applicant_reviews rv WHERE rv.response_id = ar.id) AS reviews
         FROM application_responses ar
         JOIN applications a ON a.id = ar.application_id
        WHERE ar.user_id = $1
        ORDER BY ar.id`,
      [subjectUserId],
    )
  ).rows;
  const submissions = (
    await db.query(
      `SELECT r.id AS repo_id, r.name, r.description, r.github_url, r.demo_url,
              s.status, s.created_at
         FROM submissions s
         JOIN repos r ON r.id = s.repo_id
        WHERE s.user_id = $1
        ORDER BY r.id`,
      [subjectUserId],
    )
  ).rows;

  const judgingParticipation = (
    await db.query(
      `SELECT qe.id AS queue_entry_id, qe.challenge_id, c.title AS challenge_title,
              r.id AS repo_id, r.name AS repo_name, qe.status, qe.completed_at,
              ar.scores, ar.notes AS review_notes, ar.status AS review_status
         FROM submissions s
         JOIN queue_entries qe ON qe.repo_id = s.repo_id
         JOIN challenges c ON c.id = qe.challenge_id
         JOIN repos r ON r.id = qe.repo_id
         LEFT JOIN attempt_review ar ON ar.attempt_id = qe.id
        WHERE s.user_id = $1
        ORDER BY qe.id`,
      [subjectUserId],
    )
  ).rows;
  const activityLogs = (
    await db.query(
      `SELECT al.id, a.name AS activity_name, a.category, al.logged_at, al.notes
         FROM activity_logs al JOIN activities a ON a.id = al.activity_id
        WHERE al.user_id = $1 ORDER BY al.logged_at`,
      [subjectUserId],
    )
  ).rows;
  const checkInLogs = (
    await db.query(
      `SELECT id, badge_id, check_in_method, checked_in_at
         FROM check_in_logs WHERE user_id = $1 ORDER BY checked_in_at`,
      [subjectUserId],
    )
  ).rows;
  const timeLogs = (
    await db.query(
      `SELECT id, kind, scanned_at
         FROM time_logs WHERE user_id = $1 ORDER BY scanned_at`,
      [subjectUserId],
    )
  ).rows;
  const mealRedemptions = (
    await db.query(
      `SELECT al.id, a.name AS activity_name, al.logged_at, al.notes
         FROM activity_logs al JOIN activities a ON a.id = al.activity_id
        WHERE al.user_id = $1 AND a.category = 'meal' ORDER BY al.logged_at`,
      [subjectUserId],
    )
  ).rows;
  const notificationPreferences = (
    await db.query(
      `SELECT category, channel, enabled FROM notification_preferences
        WHERE user_id = $1 ORDER BY category, channel`,
      [subjectUserId],
    )
  ).rows;
  // H61-H64: the help desk card (categories and stated schedule) and the help
  // requests the subject opened, without other people's identities.
  const helperProfile =
    (
      await db.query(
        `SELECT hp.published, hp.published_at, hp.created_at, hp.updated_at,
                COALESCE((SELECT jsonb_agg(t.name ORDER BY t.name)
                            FROM helper_topics ht JOIN help_topics t ON t.id = ht.topic_id
                           WHERE ht.user_id = hp.user_id), '[]'::jsonb) AS topics,
                COALESCE((SELECT jsonb_agg(jsonb_build_object('startsAt', ha.starts_at, 'endsAt', ha.ends_at)
                                           ORDER BY ha.starts_at)
                            FROM helper_availability ha WHERE ha.user_id = hp.user_id), '[]'::jsonb) AS availability
           FROM helper_profiles hp WHERE hp.user_id = $1`,
        [subjectUserId],
      )
    ).rows[0] ?? null;
  const helpRequests = (
    await db.query(
      `SELECT hr.id, hr.status, hr.description, hr.location, hr.other,
              hr.meeting_mode, hr.meeting_location, hr.created_at, hr.claimed_at,
              hr.resolved_at, hr.cancelled_at,
              COALESCE((SELECT jsonb_agg(t.name ORDER BY t.name)
                          FROM help_request_topics rt JOIN help_topics t ON t.id = rt.topic_id
                         WHERE rt.request_id = hr.id), '[]'::jsonb) AS topics
         FROM help_requests hr WHERE hr.requester_id = $1 ORDER BY hr.created_at`,
      [subjectUserId],
    )
  ).rows;
  // #934: the opt-in directory profile, including its consent timestamp.
  const publicProfile =
    (
      await db.query(
        `SELECT directory_visible, show_surname, show_photo, show_project, headline,
                location_note, bio, socials, share_cv, cv_filename, cv_uploaded_at,
                consented_at, created_at, updated_at
           FROM user_public_profiles WHERE user_id = $1`,
        [subjectUserId],
      )
    ).rows[0] ?? null;
  // #935: the subject's own event diary. Saved people appear by user id only;
  // their cards belong to them. Entries other attendees hold about the
  // subject are those attendees' private data and are not listed.
  const diary = (
    await db.query(
      `SELECT d.id, d.target_user_id, d.enterprise_id, e.name AS enterprise_name, d.starred,
              d.note, d.created_at, d.updated_at
         FROM diary_entries d LEFT JOIN enterprises e ON e.id = d.enterprise_id
        WHERE d.owner_id = $1 ORDER BY d.created_at, d.id`,
      [subjectUserId],
    )
  ).rows;
  const notificationOutbox = (
    await db.query(
      `SELECT id, category, channel, status, sent_at, read_at, created_at
         FROM notification_outbox WHERE user_id = $1 ORDER BY id`,
      [subjectUserId],
    )
  ).rows;
  // Device push token VALUE is deliberately omitted (device-routing secret,
  // not needed for data-subject transparency) — only metadata is exported.
  const pushTokens = (
    await db.query(
      `SELECT platform, created_at FROM push_tokens WHERE user_id = $1 ORDER BY created_at`,
      [subjectUserId],
    )
  ).rows;
  // #966: Live Activity devices, metadata only for the same reason.
  const liveActivityDevices = (
    await db.query(
      `SELECT platform, language, enabled, created_at FROM live_activity_devices
        WHERE user_id = $1 ORDER BY created_at`,
      [subjectUserId],
    )
  ).rows;
  // #966: the Live Activity kinds the user turned off for their account.
  const liveActivityKindOptOuts = (
    await db.query(
      `SELECT kind, created_at FROM live_activity_kind_opt_outs
        WHERE user_id = $1 ORDER BY kind`,
      [subjectUserId],
    )
  ).rows;
  // #966: the user's own Live Activity kind order, when they set one.
  const liveActivityKindOrder =
    (
      await db.query(`SELECT kinds, updated_at FROM live_activity_kind_orders WHERE user_id = $1`, [
        subjectUserId,
      ])
    ).rows[0] ?? null;
  const announcementReads = (
    await db.query(
      `SELECT an.announcement_id, a.title, an.read_at
         FROM announcement_reads an JOIN announcements a ON a.id = an.announcement_id
        WHERE an.user_id = $1 ORDER BY an.read_at`,
      [subjectUserId],
    )
  ).rows;
  const auditLog = (
    await db.query(
      `SELECT id, actor_id, action, source, before, after, reason, created_at
         FROM audit_log WHERE entity_type = 'user' AND entity_id = $1::text
        ORDER BY created_at`,
      [String(subjectUserId)],
    )
  ).rows;
  // Released badge codes of every edition (table badge_id_history).
  const badgeHistory = (
    await db.query<{ badge_id: string }>(
      `SELECT badge_id FROM badge_id_history WHERE user_id = $1 ORDER BY released_at, badge_id`,
      [subjectUserId],
    )
  ).rows;

  return {
    generatedAt: new Date().toISOString(),
    subject: {
      id: user.id,
      email: user.email,
      emailVerified: user.email_verified,
      name: user.name,
      surname: user.surname,
      dni: user.dni,
      image: user.image,
      // #934: the private account photo; its bytes stay downloadable from
      // GET /api/users/:id/photo, so the bundle records that one exists.
      photo: user.photo_key
        ? { contentType: photoContentType(user.photo_key), uploadedAt: user.photo_updated_at }
        : null,
      badgeId: user.badge_id,
      badgeIdHistory: badgeHistory.map((row) => row.badge_id),
      foodIntolerances: user.food_intolerances,
      foodIntoleranceNotes: user.food_intolerance_notes,
      dietaryDataState: user.dietary_data_state,
      shirtSize: user.shirt_size,
      language: user.language,
      notes: user.notes,
      createdAt: user.created_at,
    },
    permissions: { roles, effectiveCapabilities: capabilities },
    applications,
    projects: { submissions },
    publicProfile,
    helperProfile,
    helpRequests,
    diary,
    judgingParticipation,
    presence: { activityLogs, checkInLogs, timeLogs },
    meals: { redemptions: mealRedemptions },
    notifications: {
      preferences: notificationPreferences,
      outbox: notificationOutbox,
      pushTokens,
      liveActivityDevices,
      liveActivityKindOptOuts,
      liveActivityKindOrder,
      announcementReads,
    },
    audit: auditLog,
  };
}
