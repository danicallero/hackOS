import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import type { Language } from "@hackos/shared/locale";
import { type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import {
  assertFixtureSubjectScope,
  fixtureSubjectScopeErrors,
  isSyntheticOperator,
} from "../../lib/fixture-subject-scope.js";
import { likeTokens, matchesAllTokens } from "../../lib/like.js";
import type { LocalizedContent, LocalizedContentSource } from "../../lib/localized-content.js";
import { type OptionalPage, pageClause } from "../../lib/pagination.js";
import { broadcast } from "../../lib/sse.js";
import { BadRequestError, NotFoundError } from "../../runtime/errors.js";
import { type NotificationChannel, notifyMany } from "./service.js";

/**
 * H50 announcements: `fanned_out_at` marks the one-time notification fan-out.
 *
 * DELTA(H50, 0601): role/intolerance filters and explicit recipients are mutually exclusive; no
 * filter and no recipients means everyone.
 */

export interface AnnouncementInput {
  title: string;
  body: string;
  translations: AnnouncementTranslations;
  notifyUsers: boolean;
  screenPlacement: ScreenPlacement;
  publishAt: string | null;
  expiresAt: string | null;
  roleIds: number[];
  intoleranceIds: number[];
  channels: NotificationChannel[];
  recipientUserIds: number[];
}

const SCREEN_PLACEMENTS = ["none", "embedded", "fullscreen"] as const;
export type ScreenPlacement = (typeof SCREEN_PLACEMENTS)[number];
export type AnnouncementLanguage = Language;
export type AnnouncementTranslation = { title: string; body: string };
export type AnnouncementTranslations = Partial<
  Record<AnnouncementLanguage, AnnouncementTranslation>
>;

const ANNOUNCEMENT_LANGUAGES: AnnouncementLanguage[] = ["es", "gl", "en"];

function isCompleteTranslation(
  value: AnnouncementTranslation | undefined,
): value is AnnouncementTranslation {
  return Boolean(value?.title.trim() && value.body.trim());
}

/**
 * H50: an announcement may hold a single language, which is then every recipient's final fallback.
 */
function normalizeAnnouncementContent(input: {
  title: string;
  body: string;
  translations: AnnouncementTranslations;
}): Pick<AnnouncementInput, "title" | "body" | "translations"> {
  const translations = Object.fromEntries(
    ANNOUNCEMENT_LANGUAGES.flatMap((language) => {
      const value = input.translations[language];
      return isCompleteTranslation(value)
        ? [[language, { title: value.title.trim(), body: value.body.trim() }]]
        : [];
    }),
  ) as AnnouncementTranslations;
  const primary = ANNOUNCEMENT_LANGUAGES.map((language) => translations[language]).find(
    isCompleteTranslation,
  );
  return {
    title: primary?.title ?? input.title.trim(),
    body: primary?.body ?? input.body.trim(),
    translations,
  };
}

export interface Announcement {
  id: number;
  author_id: number | null;
  title: string;
  body: string;
  translations: AnnouncementTranslations;
  notify_users: boolean;
  screen_placement: ScreenPlacement;
  publish_at: string | null;
  expires_at: string | null;
  fanned_out_at: string | null;
  role_ids: number[];
  intolerance_ids: number[];
  channels: NotificationChannel[];
  created_at: string;
}

export interface PublicAnnouncement {
  id: number;
  title: string;
  body: string;
  translations: AnnouncementTranslations;
  publishAt: string | null;
  expiresAt: string | null;
  screenPlacement: ScreenPlacement;
}

function assertVisibilityWindow(
  screenPlacement: ScreenPlacement,
  notifyUsers: boolean,
  publishAt: string | null,
  expiresAt: string | null,
): void {
  if (publishAt && expiresAt && new Date(expiresAt).getTime() <= new Date(publishAt).getTime()) {
    throw new BadRequestError("An announcement must expire after it becomes visible");
  }
  if (screenPlacement === "none" && notifyUsers && expiresAt) {
    throw new BadRequestError(
      "A notify-only announcement (no screen placement) fires once at publish time and can't have an end date",
    );
  }
}

function assertTargetingExclusivity(
  screenPlacement: ScreenPlacement,
  roleIds: number[],
  intoleranceIds: number[],
  recipientUserIds: number[],
): void {
  if (recipientUserIds.length === 0) return;
  if (roleIds.length > 0 || intoleranceIds.length > 0) {
    throw new BadRequestError(
      "Choose either role/dietary targeting or specific recipients for an announcement, not both",
    );
  }
  if (screenPlacement !== "none") {
    throw new BadRequestError(
      "A screen-placed announcement can't be targeted to specific recipients — the TV feed is anonymous",
    );
  }
}

async function assertTargetingFilters(
  db: Queryable,
  roleIds: number[],
  intoleranceIds: number[],
): Promise<void> {
  const uniqueRoleIds = [...new Set(roleIds)];
  const uniqueIntoleranceIds = [...new Set(intoleranceIds)];
  if (uniqueRoleIds.length > 0) {
    const { rows } = await db.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM roles WHERE id = ANY($1::int[]) AND deleted_at IS NULL`,
      [uniqueRoleIds],
    );
    if (rows[0]?.count !== uniqueRoleIds.length) {
      throw new BadRequestError("Choose roles that are still active");
    }
  }
  if (uniqueIntoleranceIds.length > 0) {
    const { rows } = await db.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM food_intolerances WHERE id = ANY($1::int[])`,
      [uniqueIntoleranceIds],
    );
    if (rows[0]?.count !== uniqueIntoleranceIds.length) {
      throw new BadRequestError("Choose food intolerances from the current dictionary");
    }
  }
}

async function announcementFixtureMarker(
  db: Queryable,
  authorId: number | null | undefined,
  announcementId?: number,
): Promise<boolean> {
  if (authorId != null && (await isSyntheticOperator(db, authorId))) return true;
  if (announcementId == null) return false;
  const { rows } = await db.query(
    `SELECT 1
       FROM audit_log
      WHERE entity_type = 'announcement'
        AND entity_id = $1::text
        AND action = 'fixture_scope_marked'
        AND after ->> 'is_test_account' = 'true'
      LIMIT 1`,
    [announcementId],
  );
  return rows.length > 0;
}

/**
 * Account removal detaches the author, so an identity-free audit marker keeps a synthetic
 * announcement from turning into a normal one.
 */
async function markAnnouncementFixture(
  db: Queryable,
  announcementId: number,
  fixtureMarker: boolean,
): Promise<void> {
  if (!fixtureMarker) return;
  const { rows } = await db.query(
    `SELECT 1
       FROM audit_log
      WHERE entity_type = 'announcement'
        AND entity_id = $1::text
        AND action = 'fixture_scope_marked'
      LIMIT 1`,
    [announcementId],
  );
  if (rows[0]) return;
  await audit(db, {
    actorId: null,
    entityType: "announcement",
    entityId: announcementId,
    action: "fixture_scope_marked",
    source: "system",
    after: { is_test_account: true },
    ip: null,
    userAgent: null,
  });
}

function announcementFixtureMarkerSql(announcementAlias = "a", authorAlias = "author"): string {
  return `(COALESCE(${authorAlias}.is_test_account, false)
    OR EXISTS (
      SELECT 1
        FROM audit_log fixture_marker
       WHERE fixture_marker.entity_type = 'announcement'
         AND fixture_marker.entity_id = ${announcementAlias}.id::text
         AND fixture_marker.action = 'fixture_scope_marked'
         AND fixture_marker.after ->> 'is_test_account' = 'true'
    ))`;
}

async function replaceAnnouncementRecipients(
  db: Queryable,
  announcementId: number,
  recipientUserIds: number[],
  fixtureMarker: boolean,
  actorId?: number,
): Promise<void> {
  const ids = [...new Set(recipientUserIds)];
  if (ids.length > 0) {
    const { rows } = await db.query<{ id: number; is_test_account: boolean }>(
      `SELECT id, is_test_account
         FROM users
        WHERE id = ANY($1::int[])
          AND account_state = 'active' AND anonymized_at IS NULL
        ORDER BY id
        FOR SHARE`,
      [ids],
    );
    if (rows.length !== ids.length) throw new NotFoundError("Recipient user not found");
    const scopeErrors =
      actorId == null
        ? new Map()
        : await fixtureSubjectScopeErrors(
            db,
            actorId,
            rows.map((row) => row.id),
          );
    for (const row of rows) {
      const error = scopeErrors.get(row.id);
      if (error) throw error;
      if (row.is_test_account !== fixtureMarker) {
        throw new NotFoundError("Recipient user not found");
      }
    }
  }
  await db.query(`DELETE FROM announcement_recipients WHERE announcement_id = $1`, [
    announcementId,
  ]);
  if (ids.length === 0) return;
  await db.query(
    `INSERT INTO announcement_recipients (announcement_id, user_id)
     SELECT $1, unnest($2::int[])`,
    [announcementId, ids],
  );
}

async function getAnnouncementRecipientIds(
  db: Queryable,
  announcementId: number,
): Promise<number[]> {
  const { rows } = await db.query(
    `SELECT user_id FROM announcement_recipients WHERE announcement_id = $1 ORDER BY user_id`,
    [announcementId],
  );
  return rows.map((r) => Number((r as { user_id: number }).user_id));
}

/** H50/H53: the audience at mutation time, without copying recipient identities. */
export async function announcementAuditSnapshot(db: Queryable, announcement: Announcement) {
  // H53: read content and targeting under the same row lock; a stale caller
  // snapshot must never inherit another version's broader audience.
  const { rows } = await db.query<Announcement>(
    "SELECT * FROM announcements WHERE id = $1 AND event_key = current_edition() FOR UPDATE",
    [announcement.id],
  );
  const current = rows[0];
  if (!current) throw new NotFoundError("Announcement not found");
  const recipients = await getAnnouncementRecipientIds(db, current.id);
  return {
    ...current,
    audit_audience:
      current.role_ids.length === 0 &&
      current.intolerance_ids.length === 0 &&
      recipients.length === 0
        ? "broadcast"
        : "restricted",
  };
}

export interface AnnouncementRecipient {
  id: number;
  name: string | null;
  surname: string | null;
  email: string;
}

export interface AnnouncementTargetingOptions {
  roles: Array<{ id: number; name: string }>;
}

/** Spares announcement managers the broader role-management read grant. */
export async function listAnnouncementTargetingOptions(
  db: Queryable,
): Promise<AnnouncementTargetingOptions> {
  const { rows } = await db.query<{ id: number; name: string }>(
    `SELECT id, name FROM roles WHERE deleted_at IS NULL ORDER BY position DESC, name ASC`,
  );
  return { roles: rows.map((row) => ({ id: Number(row.id), name: row.name })) };
}

export async function getAnnouncementRecipients(
  db: Queryable,
  announcementId: number,
): Promise<AnnouncementRecipient[]> {
  const fixtureMarkerSql = announcementFixtureMarkerSql();
  const { rows } = await db.query(
    `SELECT u.id, u.name, u.surname, u.email
     FROM announcement_recipients ar
     JOIN users u ON u.id = ar.user_id
     JOIN announcements a ON a.id = ar.announcement_id
     LEFT JOIN users author ON author.id = a.author_id
     WHERE ar.announcement_id = $1
       AND u.account_state = 'active'
       AND u.anonymized_at IS NULL
       AND u.is_test_account = ${fixtureMarkerSql}
     ORDER BY u.id`,
    [announcementId],
  );
  return rows as AnnouncementRecipient[];
}

/** Deliberately not gated by the broader USERS_READ. */
export async function listAnnouncementRecipientCandidates(
  db: Queryable,
  query: string,
  limit: number,
  actorId?: number,
): Promise<AnnouncementRecipient[]> {
  const filter = likeTokens(query);
  const fixtureMarker = actorId == null ? false : await isSyntheticOperator(db, actorId);
  const { rows } = await db.query(
    `SELECT id, email, name, surname
       FROM users
      WHERE account_state = 'active' AND anonymized_at IS NULL
        AND is_test_account = $3
        AND ${matchesAllTokens("concat_ws(' ', email, name, surname)", "$1")}
      ORDER BY name ASC NULLS LAST, surname ASC NULLS LAST, email ASC
      LIMIT $2`,
    [filter, limit, fixtureMarker],
  );
  return rows as AnnouncementRecipient[];
}

export async function createAnnouncement(
  db: Queryable,
  authorId: number,
  input: AnnouncementInput,
  actorId: number = authorId,
): Promise<Announcement> {
  const author = await db.query<{ id: number; is_test_account: boolean }>(
    `SELECT id, is_test_account FROM users
      WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
      FOR SHARE`,
    [authorId],
  );
  if (!author.rows[0]) throw new NotFoundError("User not found");
  await assertFixtureSubjectScope(db, actorId, authorId);
  const fixtureMarker = author.rows[0].is_test_account === true;
  const content = normalizeAnnouncementContent(input);
  assertVisibilityWindow(
    input.screenPlacement,
    input.notifyUsers,
    input.publishAt,
    input.expiresAt,
  );
  assertTargetingExclusivity(
    input.screenPlacement,
    input.roleIds,
    input.intoleranceIds,
    input.recipientUserIds,
  );
  await assertTargetingFilters(db, input.roleIds, input.intoleranceIds);
  const { rows } = await db.query(
    `INSERT INTO announcements
       (author_id, title, body, translations, notify_users, screen_placement, publish_at, expires_at, role_ids, intolerance_ids, channels)
     VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10, $11)
     RETURNING *`,
    [
      authorId,
      content.title,
      content.body,
      JSON.stringify(content.translations),
      input.notifyUsers,
      input.screenPlacement,
      input.publishAt,
      input.expiresAt,
      [...new Set(input.roleIds)],
      [...new Set(input.intoleranceIds)],
      input.channels,
    ],
  );
  const created = rows[0];
  await markAnnouncementFixture(db, created.id, fixtureMarker);
  await replaceAnnouncementRecipients(
    db,
    created.id,
    input.recipientUserIds,
    fixtureMarker,
    actorId,
  );
  return created;
}

const orExisting = <T>(next: T | undefined, existing: T): T =>
  next !== undefined ? next : existing;

function mergeAnnouncementContent(existing: Announcement, input: Partial<AnnouncementInput>) {
  const title = input.title ?? existing.title;
  const body = input.body ?? existing.body;
  if (input.translations !== undefined) {
    return normalizeAnnouncementContent({ title, body, translations: input.translations });
  }
  return { title: title.trim(), body: body.trim(), translations: existing.translations };
}

function mergeAnnouncementUpdate(
  existing: Announcement,
  input: Partial<AnnouncementInput>,
  recipientUserIds: number[],
) {
  return {
    ...mergeAnnouncementContent(existing, input),
    notifyUsers: input.notifyUsers ?? existing.notify_users,
    screenPlacement: input.screenPlacement ?? existing.screen_placement,
    publishAt: orExisting(input.publishAt, existing.publish_at),
    expiresAt: orExisting(input.expiresAt, existing.expires_at),
    roleIds: input.roleIds ?? existing.role_ids ?? [],
    intoleranceIds: input.intoleranceIds ?? existing.intolerance_ids ?? [],
    channels: input.channels ?? existing.channels,
    recipientUserIds,
  };
}

export async function updateAnnouncement(
  db: Queryable,
  id: number,
  input: Partial<AnnouncementInput>,
  actorId?: number,
): Promise<Announcement> {
  const existing = await getAnnouncement(db, id, actorId);
  const fixtureMarker = await announcementFixtureMarker(db, existing.author_id, existing.id);
  const merged = mergeAnnouncementUpdate(
    existing,
    input,
    input.recipientUserIds !== undefined
      ? input.recipientUserIds
      : await getAnnouncementRecipientIds(db, id),
  );
  assertVisibilityWindow(
    merged.screenPlacement,
    merged.notifyUsers,
    merged.publishAt,
    merged.expiresAt,
  );
  assertTargetingExclusivity(
    merged.screenPlacement,
    merged.roleIds,
    merged.intoleranceIds,
    merged.recipientUserIds,
  );
  await assertTargetingFilters(db, merged.roleIds, merged.intoleranceIds);
  const { rows } = await db.query(
    `UPDATE announcements
     SET title = $2, body = $3, translations = $4::jsonb, notify_users = $5,
         screen_placement = $6, publish_at = $7, expires_at = $8,
         role_ids = $9, intolerance_ids = $10, channels = $11
     WHERE id = $1 AND event_key = current_edition()
     RETURNING *`,
    [
      id,
      merged.title,
      merged.body,
      JSON.stringify(merged.translations),
      merged.notifyUsers,
      merged.screenPlacement,
      merged.publishAt,
      merged.expiresAt,
      [...new Set(merged.roleIds)],
      [...new Set(merged.intoleranceIds)],
      merged.channels,
    ],
  );
  const updated = rows[0];
  if (!updated) throw new NotFoundError("Announcement not found");
  if (input.recipientUserIds !== undefined) {
    await replaceAnnouncementRecipients(db, id, input.recipientUserIds, fixtureMarker, actorId);
  }
  return updated;
}

export async function deleteAnnouncement(
  db: Queryable,
  id: number,
  actorId?: number,
): Promise<Announcement> {
  if (actorId != null) await getAnnouncement(db, id, actorId);
  const { rows } = await db.query(
    `DELETE FROM announcements WHERE id = $1 AND event_key = current_edition() RETURNING *`,
    [id],
  );
  if (!rows[0]) throw new NotFoundError("Announcement not found");
  return rows[0];
}

export async function getAnnouncement(
  db: Queryable,
  id: number,
  actorId?: number,
): Promise<Announcement> {
  const params: unknown[] = [id];
  const fixtureMarkerSql = announcementFixtureMarkerSql();
  const markerClause = actorId == null ? "" : ` AND ${fixtureMarkerSql} = $2`;
  if (actorId != null) params.push(await isSyntheticOperator(db, actorId));
  const { rows } = await db.query(
    `SELECT a.* FROM announcements a
       LEFT JOIN users author ON author.id = a.author_id
      WHERE a.id = $1 AND a.event_key = current_edition()${markerClause}`,
    params,
  );
  if (!rows[0]) throw new NotFoundError("Announcement not found");
  return rows[0];
}

export async function listAnnouncementsAdmin(
  db: Queryable,
  page: OptionalPage,
  actorId?: number,
): Promise<{ items: Announcement[]; total?: number }> {
  const fixtureMarkerSql = announcementFixtureMarkerSql();
  const params: unknown[] = actorId == null ? [] : [await isSyntheticOperator(db, actorId)];
  const markerClause = actorId == null ? "" : ` AND ${fixtureMarkerSql} = $1`;
  const filter = `FROM announcements a
       LEFT JOIN users author ON author.id = a.author_id
      WHERE a.event_key = current_edition()${markerClause}`;
  const countParams = [...params];
  const { rows } = await db.query(
    `SELECT a.* ${filter}
      ORDER BY a.created_at DESC, a.id DESC ${pageClause(page, params)}`,
    params,
  );
  if (page.limit === undefined) return { items: rows };
  const { rows: counted } = await db.query(`SELECT count(*)::int AS total ${filter}`, countParams);
  return { items: rows, total: counted[0].total as number };
}

/** H49/H50: notify-only rows addressed to specific people or dietary groups stay private. */
export async function listAnnouncementsPublic(db: Queryable): Promise<PublicAnnouncement[]> {
  const fixtureMarkerSql = announcementFixtureMarkerSql();
  const { rows } = await db.query(
    `SELECT a.id, a.title, a.body, a.translations, a.publish_at, a.expires_at, a.screen_placement FROM announcements a
     LEFT JOIN users author ON author.id = a.author_id
     WHERE a.event_key = current_edition()
       AND NOT ${fixtureMarkerSql}
       AND NOT (a.screen_placement = 'none'
                AND (a.intolerance_ids <> '{}'
                     OR EXISTS (SELECT 1 FROM announcement_recipients ar
                                 WHERE ar.announcement_id = a.id)))
       AND (a.publish_at IS NULL OR a.publish_at <= now())
       AND (a.expires_at IS NULL OR a.expires_at > now())
     ORDER BY a.publish_at DESC NULLS LAST, a.created_at DESC`,
  );
  return rows.map((row) => ({
    id: Number(row.id),
    title: String(row.title),
    body: String(row.body),
    translations: (row.translations as AnnouncementTranslations) ?? {},
    publishAt: row.publish_at ? new Date(row.publish_at as Date).toISOString() : null,
    expiresAt: row.expires_at ? new Date(row.expires_at as Date).toISOString() : null,
    screenPlacement: row.screen_placement as ScreenPlacement,
  }));
}

export async function markAnnouncementRead(
  db: Queryable,
  userId: number,
  announcementId: number,
): Promise<void> {
  await getAnnouncement(db, announcementId, userId); // 404s if missing or cross-fixture
  const { rows: users } = await db.query(
    `SELECT id FROM users
      WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
      FOR SHARE`,
    [userId],
  );
  if (!users[0]) throw new NotFoundError("User not found");
  await db.query(
    `INSERT INTO announcement_reads (announcement_id, user_id) VALUES ($1, $2)
     ON CONFLICT (announcement_id, user_id) DO NOTHING`,
    [announcementId, userId],
  );
}

function translatedContent(
  announcement: Announcement,
  language: string | null,
): AnnouncementTranslation {
  const translations = announcement.translations ?? {};
  const preferred = language === "es" || language === "gl" || language === "en" ? language : "es";
  return (
    translations[preferred] ??
    translations.es ??
    translations.gl ??
    translations.en ?? { title: announcement.title, body: announcement.body }
  );
}

/**
 * Always re-sends: callers must gate on `fanned_out_at IS NULL`. Each recipient's H51 preferences
 * still filter the channels, and `announcement.fanned_out_at` is mutated for the caller.
 */
export async function fanOutAnnouncements(
  db: Queryable,
  announcements: Announcement[],
): Promise<void> {
  const active = announcements.filter((announcement) => announcement.notify_users);
  if (!active.length) return;
  const { rows } = await db.query<{
    announcement_id: number;
    fixture_marker: boolean;
    id: number;
    language: string | null;
  }>(
    `WITH selected AS (
       SELECT a.id, a.event_key, a.role_ids, a.intolerance_ids,
              ${announcementFixtureMarkerSql()} AS fixture_marker,
              EXISTS (SELECT 1 FROM announcement_recipients ar WHERE ar.announcement_id = a.id) AS targeted
         FROM announcements a LEFT JOIN users author ON author.id = a.author_id
        WHERE a.id = ANY($1::int[])
     )
     SELECT a.id AS announcement_id, a.fixture_marker, u.id, u.language
       FROM selected a JOIN users u ON u.is_test_account = a.fixture_marker
      WHERE u.account_state = 'active' AND u.anonymized_at IS NULL
        AND (
          (a.targeted AND EXISTS (SELECT 1 FROM announcement_recipients ar WHERE ar.announcement_id = a.id AND ar.user_id = u.id))
          OR (NOT a.targeted
              AND (a.role_ids = '{}'::int[] OR EXISTS (
                SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id AND r.deleted_at IS NULL
                 WHERE ur.user_id = u.id AND r.id = ANY(a.role_ids)
                   AND (ur.event_key IS NULL OR ur.event_key = a.event_key)))
              AND (a.intolerance_ids = '{}'::int[] OR u.food_intolerances && a.intolerance_ids))
        )`,
    [active.map((announcement) => announcement.id)],
  );
  const byId = new Map(active.map((announcement) => [announcement.id, announcement]));
  await notifyMany(
    db,
    rows.map((recipient) => {
      const announcement = byId.get(recipient.announcement_id) as Announcement;
      const content = translatedContent(announcement, recipient.language);
      return {
        userId: recipient.id,
        category: "announcements",
        channels: announcement.channels,
        fixtureMarker: recipient.fixture_marker,
        payload: {
          template: "generic",
          subject: content.title,
          body: content.body,
          vars: { announcementId: announcement.id },
        },
      };
    }),
  );
  const updated = await db.query<{ id: number; fanned_out_at: string }>(
    `UPDATE announcements SET fanned_out_at = now() WHERE id = ANY($1::int[]) RETURNING id, fanned_out_at`,
    [active.map((announcement) => announcement.id)],
  );
  for (const row of updated.rows) {
    const announcement = byId.get(row.id);
    if (announcement) announcement.fanned_out_at = row.fanned_out_at;
  }
}

export async function fanOutAnnouncement(db: Queryable, announcement: Announcement): Promise<void> {
  return fanOutAnnouncements(db, [announcement]);
}

function isCurrentlyVisible(a: Pick<Announcement, "publish_at" | "expires_at">): boolean {
  const now = Date.now();
  const publishOk = !a.publish_at || new Date(a.publish_at).getTime() <= now;
  const expiryOk = !a.expires_at || new Date(a.expires_at).getTime() > now;
  return publishOk && expiryOk;
}

export async function fanOutIfVisibleNow(db: Queryable, announcement: Announcement): Promise<void> {
  if (!announcement.notify_users) return;
  if (announcement.fanned_out_at) return;
  // H8: only the active edition's announcements are pushed now; the publisher covers another edition
  // if it becomes active later.
  const { rows } = await db.query<{ is_active: boolean }>(
    `SELECT event_key = COALESCE((SELECT event_key FROM event_config WHERE id = 1), 'default') AS is_active
       FROM announcements WHERE id = $1`,
    [announcement.id],
  );
  if (rows[0]?.is_active !== true) return;
  if (isCurrentlyVisible(announcement)) {
    await fanOutAnnouncement(db, announcement);
  }
}

function announcementContent(announcement: Announcement): LocalizedContent {
  const pick = (field: keyof AnnouncementTranslation) =>
    Object.fromEntries(
      Object.entries(announcement.translations).map(([language, text]) => [language, text[field]]),
    );
  return { title: pick("title"), body: pick("body") };
}

/** Nobody reads a new translation once a notify-only announcement went out or a screen one expired. */
function stillShown(announcement: Announcement): boolean {
  if (announcement.screen_placement === "none") return announcement.fanned_out_at === null;
  return announcement.expires_at === null || new Date(announcement.expires_at) > new Date();
}

export const announcementTexts: LocalizedContentSource = {
  type: "announcement",
  completeLanguages: true,
  async list(db, actorId) {
    const { items } = await listAnnouncementsAdmin(db, { offset: 0 }, actorId);
    return items.filter(stillShown).map((item) => ({
      id: String(item.id),
      label: item.title,
      content: announcementContent(item),
    }));
  },
  async edit(actorId, id, change) {
    const updated = await withTransaction(async (client) => {
      const before = await announcementAuditSnapshot(
        client,
        await getAnnouncement(client, Number(id), actorId),
      );
      const next = change(announcementContent(before)) as Record<
        keyof AnnouncementTranslation,
        Partial<Record<Language, string>>
      >;
      const translations = Object.fromEntries(
        ANNOUNCEMENT_LANGUAGES.flatMap((language) => {
          const text = { title: next.title[language] ?? "", body: next.body[language] ?? "" };
          if (!text.title.trim() && !text.body.trim()) return [];
          if (!isCompleteTranslation(text))
            throw new BadRequestError("An announcement needs its title and body in each language", {
              code: ERROR_REASONS.TRANSLATION_LANGUAGE_INCOMPLETE,
            });
          return [[language, text]];
        }),
      ) as AnnouncementTranslations;
      const announcement = await updateAnnouncement(
        client,
        before.id,
        { title: before.title, body: before.body, translations },
        actorId,
      );
      await audit(client, {
        actorId,
        entityType: "announcement",
        entityId: before.id,
        action: "update",
        before,
        after: await announcementAuditSnapshot(client, announcement),
      });
      return announcement;
    });
    await broadcast(SSE_TOPICS.CONTENT, EVENTS.CONTENT_ANNOUNCEMENT, updated);
  },
};
