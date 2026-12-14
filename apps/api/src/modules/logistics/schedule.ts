import { DEFAULT_ACTIVITY_KIND, isMealActivityKind } from "@hackos/shared/activity-kinds";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import type { AttendanceKind } from "@hackos/shared/onboarding";
import type { PoolClient } from "pg";
import type { Queryable } from "../../db/pool.js";
import { pool, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { type AuthorizationContext, userHasAnyCapability } from "../../lib/capabilities.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../lib/errors.js";
import { likeTokens, matchesAllTokens } from "../../lib/like.js";
import { photoUrl } from "../../lib/profile-files.js";
import { broadcast } from "../../lib/sse.js";
import { currentEventKey } from "../event/context.js";
import { REVIEW_FIXTURE_ROLES } from "../identity/review-fixture-roles.js";
import { requestLiveActivitySync } from "../live-activities/kick.js";
import { normalizeLanguage } from "../notifications/templates.js";
import type { Language } from "../notifications/translate/index.js";
import { isTranslationAvailable, translateFields } from "../notifications/translate/index.js";
import { assertRsvpRoles, validateRsvpSettings } from "../rsvps/settings.js";
import { ENTERPRISE_HAS_SYNTHETIC } from "../sponsors/service.js";
import { roleAudienceTagsForUsers } from "./role-audiences.js";
import { copySlotToActivity, unplaceActivity } from "./sponsor-activity-sync.js";

const SCHEDULE_COLUMNS =
  "id, title, description, location, type, requires_scan, starts_at, ends_at, visibility, publish_at, reminded_at, audiences, contact_note, notes, primary_language, title_i18n, description_i18n, live_activity_audience, sponsor_slot, sponsor_reference, claimed_enterprise_id, guest_speakers, created_at, updated_at";

const CLAIM_HOLDER = `(SELECT jsonb_build_object('id', e.id, 'name', e.name) FROM enterprises e
              WHERE e.id = schedule.claimed_enterprise_id) AS claimed_by`;

function claimedBy(row: Record<string, unknown>) {
  return (row.claimed_by ?? null) as { id: number; name: string } | null;
}

const ALL_LANGUAGES: Language[] = ["es", "gl", "en"];

/**
 * Extends H50's translate-on-demand mechanism (announcements) to schedule
 * items (and, mirrored, their linked activity — see the `activities`
 * mirroring in createScheduleItem/updateScheduleItem/saveScheduleTranslations
 * below): `title`/`description` stay the canonical mirror of whatever
 * language the item was authored in. That language (`primaryLanguage`) is
 * never chosen by hand — it's set once at creation from the author's own
 * account language (`users.language`) and never changes after, so there's no
 * picker in either client; staff just type the title/description, in
 * whatever language actually comes out (translation always auto-detects the
 * source rather than trusting this field — see translateScheduleContent).
 * Per-field `_i18n` jsonb columns (title_i18n/description_i18n), matching
 * the challenges (H44) convention rather than announcements' single blob, so
 * title and description can be filled independently. Once a locale has
 * translated text, automatic translation never overwrites it again (mirrors
 * announcements' "only fill languages that are still empty" rule) — to redo
 * one, blank it out by hand first, then translate again.
 */
export type ScheduleTranslation = { title?: string; description?: string | null };
export type ScheduleTranslations = Partial<Record<Language, ScheduleTranslation>>;

/**
 * A scanner activity mirrors its schedule item's category verbatim (H25, H26)
 * — the kind ids are the shared registry's, so "which categories are meals"
 * is answered by `isMealActivityKind`, never by a hardcoded `'meal'`.
 */
function toActivityCategory(type: string | null): string {
  return type ?? DEFAULT_ACTIVITY_KIND;
}

/**
 * Who a live schedule item is shown to, on top of always-on staff visibility
 * (staff see every live item unconditionally — never stored). Empty means
 * everyone, anonymous site/TV visitors included; otherwise only holders of at
 * least one named publicly visible role.
 */
export type ScheduleAudience = `role:${number}`;

/** The roles an item can be addressed to: those marked as publicly visible. */
export async function listAudienceRoles(db: Queryable = pool) {
  const { rows } = await db.query<{ id: number; name: string }>(
    `SELECT id, name FROM roles
      WHERE is_visible AND deleted_at IS NULL AND NOT (name = ANY($1::text[]))
      ORDER BY position DESC, name, id`,
    [Object.values(REVIEW_FIXTURE_ROLES).map((role) => role.name)],
  );
  return rows.map((row) => ({ id: Number(row.id), name: row.name }));
}

/** Every `role:<id>` an item names must be an existing publicly visible role. */
async function assertAudienceRoles(db: Queryable, audiences: readonly string[]) {
  const ids = audiences.flatMap((tag) => (tag.startsWith("role:") ? [Number(tag.slice(5))] : []));
  if (ids.length === 0) return;
  const { rows } = await db.query<{ id: number }>(
    `SELECT id FROM roles WHERE id = ANY($1::int[]) AND is_visible AND deleted_at IS NULL`,
    [ids],
  );
  if (rows.length !== new Set(ids).size)
    throw new BadRequestError("Audience roles must be existing publicly visible roles", {
      code: ERROR_REASONS.SCHEDULE_AUDIENCE_ROLE_INVALID,
    });
}

export interface ScheduleInput {
  title: string;
  description?: string | null;
  location?: string | null;
  type?: string | null;
  requiresScan?: boolean;
  startsAt: Date;
  endsAt: Date;
  visibility: "shown" | "hidden";
  publishAt?: Date | null;
  audiences?: string[];
  contactNote?: string | null;
  notes?: string | null;
  /** #966: the item's audience gets an attendee Live Activity. */
  liveActivityAudience?: boolean;
  /** Language `title`/`description` are written in; defaults to the author's account language. */
  titleLanguage?: Language;
  /** Create the item already asking attendance to these kinds. */
  rsvp?: { enabled: boolean; kinds: AttendanceKind[]; roleIds?: number[] };
  /** Speakers, in display order. */
  speakerUserIds?: number[];
  /** Companies the item is linked to, with or without a speaker. */
  enterpriseIds?: number[];
  /** Speakers without an account, listed by name. */
  guestSpeakers?: string[];
  /** H68: a company can claim this item. */
  sponsorSlot?: boolean;
  /** H68: shown to companies in the slot agenda as context; never claimable. */
  sponsorReference?: boolean;
}

export interface SchedulePatch {
  title?: string;
  description?: string | null;
  location?: string | null;
  type?: string | null;
  requiresScan?: boolean;
  startsAt?: Date;
  endsAt?: Date;
  visibility?: "shown" | "hidden";
  publishAt?: Date | null;
  audiences?: string[];
  contactNote?: string | null;
  notes?: string | null;
  liveActivityAudience?: boolean;
  /** Language `title`/`description` are written in; defaults to the editor's account language. */
  titleLanguage?: Language;
  /** Replaces the whole speaker list, in display order; omitted keeps it. */
  speakerUserIds?: number[];
  /** Replaces the whole company list; omitted keeps it. */
  enterpriseIds?: number[];
  guestSpeakers?: string[];
  sponsorSlot?: boolean;
  sponsorReference?: boolean;
}

/** A person speaking at an item, with the company they belong to when it is shown. */
export interface ScheduleSpeaker {
  userId: number;
  name: string;
  /** Given name and surname on their own, for initials. */
  firstName: string;
  surname: string | null;
  avatarUrl: string | null;
  /** Every company the speaker belongs to that the caller may see, oldest membership first. */
  enterprises: { id: number; name: string }[];
}

/** A company an item is linked to. */
export interface ScheduleEnterprise {
  id: number;
  name: string;
  logoUrl: string | null;
}

export interface ScheduleLinks {
  speakers: ScheduleSpeaker[];
  enterprises: ScheduleEnterprise[];
}

const orNull = <T>(value: unknown) => (value as T | null | undefined) ?? null;
const isoOrNull = (value: unknown) => (value instanceof Date ? value.toISOString() : null);

/** Columns every schedule read exposes the same way, whoever the reader is. */
function sharedFields(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    title: String(row.title),
    description: orNull<string>(row.description),
    location: orNull<string>(row.location),
    type: orNull<string>(row.type),
    startsAt: (row.starts_at as Date).toISOString(),
    endsAt: (row.ends_at as Date).toISOString(),
    publishAt: isoOrNull(row.publish_at),
    primaryLanguage: (orNull<Language>(row.primary_language) ?? "es") as Language,
    titleI18n: orNull<Record<string, string>>(row.title_i18n) ?? {},
    descriptionI18n: orNull<Record<string, string | null>>(row.description_i18n) ?? {},
    guestSpeakers: orNull<string[]>(row.guest_speakers) ?? [],
  };
}

export function serialize(row: Record<string, unknown>) {
  return {
    ...sharedFields(row),
    requiresScan: Boolean(row.requires_scan),
    visibility: String(row.visibility),
    remindedAt: isoOrNull(row.reminded_at),
    audiences: orNull<string[]>(row.audiences) ?? [],
    contactNote: orNull<string>(row.contact_note),
    notes: orNull<string>(row.notes),
    liveActivityAudience: Boolean(row.live_activity_audience),
    sponsorSlot: Boolean(row.sponsor_slot),
    sponsorReference: Boolean(row.sponsor_reference),
    createdAt: (row.created_at as Date).toISOString(),
    updatedAt: (row.updated_at as Date).toISOString(),
  };
}

/**
 * Hiding an item by hand has to stick. `publish_at` is left behind when the
 * publisher reveals an item (revealDueScheduleItems), so an item hidden again
 * later still carries a due date — and the next publisher tick would flip it
 * straight back to 'shown'. A publish date already in the past has done its
 * job, so clear it whenever staff hides an item; a *future* one survives,
 * since "hide it again until Saturday" is a real intent (H59).
 */
function clearSpentPublishAt<T extends { visibility: "shown" | "hidden"; publishAt: Date | null }>(
  next: T,
  now = new Date(),
): T {
  if (next.visibility !== "hidden" || next.publishAt === null) return next;
  return next.publishAt.getTime() <= now.getTime() ? { ...next, publishAt: null } : next;
}

/** The account's own UI language (`users.language`), defaulted like every other language lookup in the codebase (templates.ts's normalizeLanguage). */
export async function getUserLanguage(userId: number): Promise<Language> {
  const { rows } = await pool.query(`SELECT language FROM users WHERE id = $1`, [userId]);
  return normalizeLanguage((rows[0] as { language?: string } | undefined)?.language);
}

/** H68: meals are scannable and owed to everyone, so a company never writes one. */
function assertNotSlotAndReference(sponsorSlot: boolean, sponsorReference: boolean) {
  if (sponsorSlot && sponsorReference)
    throw new BadRequestError("A sponsor slot cannot also be a reference", {
      code: ERROR_REASONS.SPONSOR_REFERENCE_SLOT,
    });
}

function assertSlotKind(type: string | null | undefined) {
  if (isMealActivityKind(type ?? null))
    throw new BadRequestError("A meal cannot be a sponsor slot", {
      code: ERROR_REASONS.SPONSOR_SLOT_MEAL,
    });
}

function assertWindow(startsAt: Date, endsAt: Date) {
  if (endsAt.getTime() <= startsAt.getTime()) {
    throw new BadRequestError("endsAt must be after startsAt", {
      code: ERROR_REASONS.SCHEDULE_ENDS_BEFORE_STARTS,
    });
  }
}

export async function emitScheduleChanged(data: unknown) {
  await broadcast(SSE_TOPICS.CONTENT, EVENTS.CONTENT_SCHEDULE_CHANGED, data);
  // #966 (H25, H59): staff and attendee Live Activities follow schedule items.
  await requestLiveActivitySync();
}

/**
 * Scheduled reveal trigger (H47/H48, issue #80). Mirrors
 * challenges/service.ts's revealDueChallenges: a bare UPDATE...WHERE is
 * concurrency-safe on its own (row locks acquired atomically by Postgres),
 * no explicit SELECT...FOR UPDATE needed for this style of flip. Unlike
 * challenges, publish_at is left intact rather than nulled — admins still
 * see "when this was scheduled to go live" via serialize()/GET /api/schedule,
 * and leaving it doesn't cause re-triggering since visibility='hidden' no
 * longer matches once flipped.
 */
export async function revealDueScheduleItems(client: Queryable = pool): Promise<number[]> {
  const { rows } = await client.query(
    `UPDATE schedule
        SET visibility = 'shown'
      WHERE visibility = 'hidden'
        AND event_key = current_edition()
        AND publish_at IS NOT NULL
        AND publish_at <= now()
      RETURNING id`,
  );
  return rows.map((r: { id: number }) => Number(r.id));
}

/**
 * Speakers and companies for a batch of items, two queries in all. A hidden
 * (or fixture) company is invisible to anyone who is not staff; a speaker's
 * photo is only linked while they share it on their public profile.
 */
export async function loadScheduleLinks(
  ids: number[],
  isStaff: boolean,
  db: Queryable = pool,
): Promise<Map<number, ScheduleLinks>> {
  const links = new Map<number, ScheduleLinks>();
  if (ids.length === 0) return links;
  const entry = (id: number) => {
    let current = links.get(id);
    if (!current) {
      current = { speakers: [], enterprises: [] };
      links.set(id, current);
    }
    return current;
  };
  const [{ rows: speakerRows }, { rows: enterpriseRows }] = await Promise.all([
    db.query(
      `SELECT ss.schedule_id, u.id AS user_id, btrim(u.name || ' ' || COALESCE(u.surname, '')) AS name,
              u.name AS first_name, NULLIF(btrim(u.surname), '') AS surname,
              CASE WHEN p.directory_visible AND p.show_photo
                        AND u.is_test_account = false
                        AND EXISTS (SELECT 1 FROM user_event_access a WHERE a.user_id = u.id)
                   THEN u.photo_key END AS photo_key,
              COALESCE(ent.list, '[]'::jsonb) AS enterprises
         FROM schedule_speakers ss
         JOIN users u ON u.id = ss.user_id
          AND u.account_state = 'active' AND u.anonymized_at IS NULL
         LEFT JOIN user_public_profiles p ON p.user_id = u.id
         LEFT JOIN LATERAL (
           SELECT jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name) ORDER BY m.sp_id) AS list
             FROM (SELECT e.id, e.name, min(sp.id) AS sp_id
                     FROM sponsors sp
                     JOIN enterprises e ON e.id = sp.enterprise_id
                    WHERE sp.user_id = u.id
                      AND e.event_key = (SELECT s.event_key FROM schedule s WHERE s.id = ss.schedule_id)
                      AND ($2::boolean OR (e.visibility = 'visible' AND NOT ${ENTERPRISE_HAS_SYNTHETIC}))
                    GROUP BY e.id, e.name) m
         ) ent ON true
        WHERE ss.schedule_id = ANY($1::int[])
        ORDER BY ss.schedule_id, ss.position, ss.user_id`,
      [ids, isStaff],
    ),
    db.query(
      `SELECT se.schedule_id, e.id, e.name, e.logo_url
         FROM schedule_enterprises se
         JOIN enterprises e ON e.id = se.enterprise_id
        WHERE se.schedule_id = ANY($1::int[])
          AND ($2::boolean OR (e.visibility = 'visible' AND NOT ${ENTERPRISE_HAS_SYNTHETIC}))
        ORDER BY se.schedule_id, se.position, e.name, e.id`,
      [ids, isStaff],
    ),
  ]);
  for (const row of speakerRows as Record<string, unknown>[]) {
    const userId = Number(row.user_id);
    entry(Number(row.schedule_id)).speakers.push({
      userId,
      name: String(row.name),
      firstName: String(row.first_name),
      surname: (row.surname as string | null) ?? null,
      avatarUrl: photoUrl(userId, (row.photo_key as string | null) ?? null),
      enterprises: ((row.enterprises as { id: number; name: string }[]) ?? []).map((e) => ({
        id: Number(e.id),
        name: e.name,
      })),
    });
  }
  for (const row of enterpriseRows as Record<string, unknown>[]) {
    entry(Number(row.schedule_id)).enterprises.push({
      id: Number(row.id),
      name: String(row.name),
      logoUrl: (row.logo_url as string | null) ?? null,
    });
  }
  return links;
}

const NO_LINKS: ScheduleLinks = { speakers: [], enterprises: [] };

/** Ids currently linked to an item, for the audit trail. */
async function currentLinkIds(client: Queryable, scheduleId: number) {
  const [{ rows: speakers }, { rows: enterprises }] = await Promise.all([
    client.query<{ user_id: number }>(
      `SELECT user_id FROM schedule_speakers WHERE schedule_id = $1 ORDER BY position, user_id`,
      [scheduleId],
    ),
    client.query<{ enterprise_id: number }>(
      `SELECT enterprise_id FROM schedule_enterprises WHERE schedule_id = $1 ORDER BY position, enterprise_id`,
      [scheduleId],
    ),
  ]);
  return {
    speakerUserIds: speakers.map((r) => Number(r.user_id)),
    enterpriseIds: enterprises.map((r) => Number(r.enterprise_id)),
  };
}

/**
 * Replace-all write of an item's speakers and companies, each in the order given.
 * An omitted list is left alone; an unknown id fails the whole write.
 */
async function replaceScheduleLinks(
  client: Queryable,
  scheduleId: number,
  links: { speakerUserIds?: number[]; enterpriseIds?: number[] },
) {
  if (links.speakerUserIds) {
    const ids = [...new Set(links.speakerUserIds)];
    if (ids.length > 0) {
      const { rows } = await client.query<{ id: number }>(
        `SELECT id FROM users WHERE id = ANY($1::int[]) AND account_state = 'active' AND anonymized_at IS NULL`,
        [ids],
      );
      const known = new Set(rows.map((r) => Number(r.id)));
      const unknown = ids.filter((id) => !known.has(id));
      if (unknown.length > 0)
        throw new BadRequestError("Speakers must be existing active users", {
          unknownSpeakerUserIds: unknown,
        });
    }
    await client.query(`DELETE FROM schedule_speakers WHERE schedule_id = $1`, [scheduleId]);
    if (ids.length > 0)
      await client.query(
        `INSERT INTO schedule_speakers (schedule_id, user_id, position)
         SELECT $1, t.user_id, t.ord - 1 FROM unnest($2::int[]) WITH ORDINALITY AS t(user_id, ord)`,
        [scheduleId, ids],
      );
  }
  if (links.enterpriseIds) {
    const ids = [...new Set(links.enterpriseIds)];
    if (ids.length > 0) {
      const { rows } = await client.query<{ id: number }>(
        `SELECT id FROM enterprises
          WHERE id = ANY($1::int[])
            AND event_key = (SELECT event_key FROM schedule WHERE id = $2)`,
        [ids, scheduleId],
      );
      const known = new Set(rows.map((r) => Number(r.id)));
      const unknown = ids.filter((id) => !known.has(id));
      if (unknown.length > 0)
        throw new BadRequestError("Companies must be existing enterprises", {
          unknownEnterpriseIds: unknown,
        });
    }
    await client.query(`DELETE FROM schedule_enterprises WHERE schedule_id = $1`, [scheduleId]);
    if (ids.length > 0)
      await client.query(
        `INSERT INTO schedule_enterprises (schedule_id, enterprise_id, position)
         SELECT $1, t.enterprise_id, t.ord - 1
           FROM unnest($2::int[]) WITH ORDINALITY AS t(enterprise_id, ord)`,
        [scheduleId, ids],
      );
  }
}

/** A written item as staff get it back: the plain row plus its speakers and companies. */
async function withLinks<T extends { id: number }>(
  client: Queryable,
  item: T,
): Promise<T & ScheduleLinks> {
  const links = (await loadScheduleLinks([item.id], true, client)).get(item.id) ?? NO_LINKS;
  return { ...item, ...links };
}

/** Shared by listSchedule and listScheduleForAudiences (H59) — one owners query for a batch of ids. */
async function loadOwnersByScheduleId(ids: number[]): Promise<Map<number, ScheduleOwner[]>> {
  const ownersByScheduleId = new Map<number, ScheduleOwner[]>();
  if (ids.length === 0) return ownersByScheduleId;
  const { rows: ownerRows } = await pool.query(
    `SELECT so.id, so.schedule_id, so.user_id, u.name, u.surname, u.email,
            so.free_text_name, so.assigned_at
      FROM schedule_owners so
       LEFT JOIN users u ON u.id = so.user_id
      WHERE so.schedule_id = ANY($1::int[])
        AND (so.user_id IS NULL OR (u.account_state = 'active' AND u.anonymized_at IS NULL))`,
    [ids],
  );
  for (const row of ownerRows as Record<string, unknown>[]) {
    const owner = serializeOwner(row);
    const list = ownersByScheduleId.get(owner.scheduleId) ?? [];
    list.push(owner);
    ownersByScheduleId.set(owner.scheduleId, list);
  }
  return ownersByScheduleId;
}

/**
 * Full unfiltered listing for SCHEDULE_MANAGE holders — the Manage Schedule
 * table's data source. listScheduleForAudiences also includes draft/hidden
 * items for any staff caller now (H59 follow-up); this one exists separately
 * because SCHEDULE_MANAGE is the write capability, so it's the natural place
 * for bulk-management concerns, not because it sees more than staff do.
 */
export async function listSchedule() {
  const { rows } = await pool.query(
    `SELECT ${SCHEDULE_COLUMNS},
            (SELECT min(a.id) FROM activities a WHERE a.schedule_id = schedule.id) AS activity_id,
            ${CLAIM_HOLDER},
            (SELECT p.id FROM sponsor_activities p WHERE p.schedule_id = schedule.id)
              AS sponsor_activity_id
       FROM schedule
      WHERE event_key = current_edition()
      ORDER BY starts_at ASC, id ASC`,
  );
  const ids = rows.map((r) => Number(r.id));
  const [ownersByScheduleId, linksByScheduleId] = await Promise.all([
    loadOwnersByScheduleId(ids),
    loadScheduleLinks(ids, true),
  ]);
  return {
    items: rows.map((row) => ({
      ...serialize(row),
      // H25: lets a client open the scanner of this item's activity.
      activityId: row.activity_id === null ? null : Number(row.activity_id),
      claimedBy: claimedBy(row),
      sponsorActivityId: row.sponsor_activity_id === null ? null : Number(row.sponsor_activity_id),
      owners: ownersByScheduleId.get(Number(row.id)) ?? [],
      ...(linksByScheduleId.get(Number(row.id)) ?? NO_LINKS),
    })),
  };
}

async function insertRsvpSettings(
  client: Queryable,
  activityId: number,
  type: string | null,
  rsvp: { kinds: AttendanceKind[]; roleIds?: number[] },
): Promise<void> {
  const settings = {
    enabled: true,
    kinds: [...rsvp.kinds].sort((a, b) => a.localeCompare(b)),
    roleIds: [...(rsvp.roleIds ?? [])].sort((a, b) => a - b),
    nameI18n: null,
    descriptionI18n: null,
    rsvpDate: null,
    closesAt: null,
  };
  validateRsvpSettings(settings, isMealActivityKind(type));
  await assertRsvpRoles(client, settings.roleIds);
  const eventKey = await currentEventKey(client);
  await client.query(
    `INSERT INTO activity_rsvp_settings (activity_id, event_key, enabled, kinds, role_ids)
         VALUES ($1, $2, $3, $4::text[], $5::int[])`,
    [activityId, eventKey, settings.enabled, settings.kinds, settings.roleIds],
  );
}

export async function createScheduleItem(actorId: number | null, input: ScheduleInput) {
  assertWindow(input.startsAt, input.endsAt);
  if (input.sponsorSlot) assertSlotKind(input.type);
  assertNotSlotAndReference(input.sponsorSlot === true, input.sponsorReference === true);
  const requiresScan = isMealActivityKind(input.type) || input.requiresScan === true;
  const audiences = input.audiences ?? [];
  await assertAudienceRoles(pool, audiences);
  const { visibility, publishAt } = {
    visibility: input.visibility,
    publishAt: input.publishAt ?? null,
  };
  // The author's own account language, not a picker — see the module doc
  // comment above ScheduleTranslation.
  const primaryLanguage =
    input.titleLanguage ?? (actorId == null ? "es" : await getUserLanguage(actorId));
  const created = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO schedule
         (title, description, location, type, requires_scan, starts_at, ends_at, visibility, publish_at, audiences, contact_note, notes, primary_language, live_activity_audience, sponsor_slot, guest_speakers, sponsor_reference)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
       RETURNING ${SCHEDULE_COLUMNS}`,
      [
        input.title,
        input.description ?? null,
        input.location ?? null,
        input.type ?? null,
        requiresScan,
        input.startsAt,
        input.endsAt,
        visibility,
        publishAt,
        audiences,
        input.contactNote ?? null,
        input.notes ?? null,
        primaryLanguage,
        input.liveActivityAudience ?? false,
        input.sponsorSlot ?? false,
        input.guestSpeakers ?? [],
        input.sponsorReference ?? false,
      ],
    );
    const item = serialize(rows[0]);
    const { rows: activities } = await client.query<{ id: number }>(
      `INSERT INTO activities (name, description, category, requires_scan, schedule_id, primary_language)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [
        item.title,
        item.description,
        toActivityCategory(item.type),
        item.requiresScan,
        item.id,
        item.primaryLanguage,
      ],
    );
    const activityId = activities[0]?.id;
    if (activityId === undefined) throw new Error("Activity insert returned no id");
    await replaceScheduleLinks(client, item.id, input);
    const rsvp = input.rsvp;
    if (rsvp?.enabled) await insertRsvpSettings(client, activityId, item.type, rsvp);
    await audit(client, {
      actorId,
      entityType: "schedule",
      entityId: item.id,
      action: "create",
      after: {
        ...item,
        rsvp: rsvp?.enabled ? rsvp : null,
        ...(await currentLinkIds(client, item.id)),
      },
    });
    return { item, withLinks: await withLinks(client, item) };
  });
  await emitScheduleChanged({ action: "create", item: created.item });
  return autoTranslateOnCreate(actorId, created.withLinks);
}

/**
 * Best-effort auto-translate a freshly created item's title/description into
 * every non-primary UI locale — this is what makes translation happen
 * automatically for the manage table's quick "New item" row, which has no UI
 * of its own for translations. Every locale on a new item starts blank, so
 * this can never clobber anything; a provider hiccup (or none configured)
 * just leaves the item exactly as created: the failure is only logged.
 */
async function autoTranslateOnCreate<T extends ReturnType<typeof serialize>>(
  actorId: number | null,
  item: T,
) {
  if (!isTranslationAvailable() || !item.title.trim()) return item;
  try {
    return await translateScheduleContent(
      { title: item.title, description: item.description },
      ALL_LANGUAGES.filter((language) => language !== item.primaryLanguage),
    ).then((translations) => saveScheduleTranslations(actorId, item.id, translations, item));
  } catch (err) {
    console.error("[schedule] auto-translate failed", item.id, err);
    return item;
  }
}

/**
 * Re-anchors primary_language to the editor's own account language whenever
 * they submit a title (the full edit form always resolves/edits `title` in
 * the *viewer's* language now — see docs/notifications.md). The previous
 * primary language's canonical text is preserved as a regular translation
 * entry rather than lost; whatever text is about to become canonical is
 * dropped from the i18n map so it isn't duplicated in both places. A no-op
 * when the editor's language already matches, or when `patch.title` is
 * absent (a partial edit — reschedule, audience toggle — never touches
 * language anchoring).
 */
function reanchorPrimaryLanguage(
  current: Record<string, unknown>,
  actorLanguage: Language | null,
  patchHasTitle: boolean,
): {
  primaryLanguage: Language;
  titleI18n: Record<string, string>;
  descriptionI18n: Record<string, string | null>;
} {
  const oldPrimary = current.primary_language as Language;
  const titleI18n = { ...((current.title_i18n as Record<string, string> | null) ?? {}) };
  const descriptionI18n = {
    ...((current.description_i18n as Record<string, string | null> | null) ?? {}),
  };
  if (!patchHasTitle || actorLanguage === null || actorLanguage === oldPrimary) {
    return { primaryLanguage: oldPrimary, titleI18n, descriptionI18n };
  }
  titleI18n[oldPrimary] = current.title as string;
  descriptionI18n[oldPrimary] = (current.description as string | null) ?? null;
  delete titleI18n[actorLanguage];
  delete descriptionI18n[actorLanguage];
  return { primaryLanguage: actorLanguage, titleI18n, descriptionI18n };
}

type ScheduleRow = Record<string, unknown>;

/** The row an edit writes: stored values overlaid with whatever the patch names. */
function mergeSchedulePatch(
  current: ScheduleRow,
  patch: SchedulePatch,
  actorLanguage: Language | null,
) {
  const keepUnlessSet = <T>(next: T | undefined, stored: unknown) =>
    next === undefined ? stored : next;
  const startsAt = patch.startsAt ?? (current.starts_at as Date);
  const endsAt = patch.endsAt ?? (current.ends_at as Date);
  const type = keepUnlessSet(patch.type, current.type) as string | null;
  const audiences = patch.audiences ?? (current.audiences as string[]);
  const requiresScan =
    isMealActivityKind(type) ||
    patch.requiresScan === true ||
    (patch.requiresScan === undefined && Boolean(current.requires_scan));
  assertWindow(startsAt, endsAt);
  const sponsorSlot = patch.sponsorSlot ?? Boolean(current.sponsor_slot);
  const sponsorReference = patch.sponsorReference ?? Boolean(current.sponsor_reference);
  assertNotSlotAndReference(sponsorSlot, sponsorReference);
  if (sponsorSlot) assertSlotKind(type);
  else if (current.claimed_enterprise_id != null)
    throw new ConflictError("Release the slot before turning it into a normal activity", {
      code: ERROR_REASONS.SPONSOR_SLOT_TAKEN,
    });
  const { visibility, publishAt } = clearSpentPublishAt({
    visibility: patch.visibility ?? (current.visibility as "shown" | "hidden"),
    publishAt: keepUnlessSet(patch.publishAt, current.publish_at) as Date | null,
  });
  return {
    title: patch.title ?? current.title,
    description: keepUnlessSet(patch.description, current.description),
    location: keepUnlessSet(patch.location, current.location),
    type,
    requiresScan,
    startsAt,
    endsAt,
    visibility,
    publishAt,
    audiences,
    contactNote: keepUnlessSet(patch.contactNote, current.contact_note),
    notes: keepUnlessSet(patch.notes, current.notes),
    liveActivityAudience: patch.liveActivityAudience ?? current.live_activity_audience,
    guestSpeakers: patch.guestSpeakers ?? current.guest_speakers,
    sponsorSlot,
    sponsorReference,
    ...reanchorPrimaryLanguage(current, actorLanguage, patch.title !== undefined),
  };
}

/** The write behind an edit, for callers already holding a transaction. */
export async function applyScheduleUpdate(
  client: PoolClient,
  actorId: number | null,
  id: number,
  patch: SchedulePatch,
  /** Fields whose stored translations no longer match and must not survive the write. */
  dropTranslations: ("title" | "description")[] = [],
) {
  // A single-language entry may be written in a language other than the
  // editor's own (the editor filled only that one), so the client names it.
  const actorLanguage =
    patch.titleLanguage ?? (actorId == null ? null : await getUserLanguage(actorId));
  const current = await client.query(
    `SELECT ${SCHEDULE_COLUMNS}
         FROM schedule WHERE id = $1 FOR UPDATE`,
    [id],
  );
  if (!current.rows[0])
    throw new NotFoundError("Schedule item not found", {
      id,
      code: ERROR_REASONS.SCHEDULE_ITEM_NOT_FOUND,
    });
  const before = { ...serialize(current.rows[0]), ...(await currentLinkIds(client, id)) };
  const next = mergeSchedulePatch(current.rows[0], patch, actorLanguage);
  if (dropTranslations.includes("title")) next.titleI18n = {};
  if (dropTranslations.includes("description")) next.descriptionI18n = {};
  if (patch.audiences) await assertAudienceRoles(client, patch.audiences);

  const { rows } = await client.query(
    `UPDATE schedule
          SET title = $2,
              description = $3,
              location = $4,
              type = $5,
              requires_scan = $6,
              starts_at = $7,
              ends_at = $8,
              visibility = $9,
              publish_at = $10,
              audiences = $11,
              contact_note = $12,
              notes = $13,
              primary_language = $14,
              title_i18n = $15,
              description_i18n = $16,
              live_activity_audience = $17,
              guest_speakers = $18,
              sponsor_slot = $19,
              sponsor_reference = $20
        WHERE id = $1
        RETURNING ${SCHEDULE_COLUMNS}`,
    [
      id,
      next.title,
      next.description,
      next.location,
      next.type,
      next.requiresScan,
      next.startsAt,
      next.endsAt,
      next.visibility,
      next.publishAt,
      next.audiences,
      next.contactNote,
      next.notes,
      next.primaryLanguage,
      next.titleI18n,
      next.descriptionI18n,
      next.liveActivityAudience,
      next.guestSpeakers,
      next.sponsorSlot,
      next.sponsorReference,
    ],
  );
  await replaceScheduleLinks(client, id, patch);
  const plain = serialize(rows[0]);
  const after = { ...plain, ...(await currentLinkIds(client, id)) };
  await mirrorToLinkedActivity(client, id, after);
  await copySlotToActivity(client, actorId, id);
  await audit(client, {
    actorId,
    entityType: "schedule",
    entityId: id,
    action: "update",
    before,
    after,
  });
  return { plain, withLinks: await withLinks(client, plain) };
}

export async function updateScheduleItem(actorId: number | null, id: number, patch: SchedulePatch) {
  const updated = await withTransaction((client) =>
    applyScheduleUpdate(client, actorId, id, patch),
  );
  await emitScheduleChanged({ action: "update", item: updated.plain });
  return updated.withLinks;
}

/** Replaces what an item says; its time, place and publication stay (H68). */
export async function writeSlotContent(
  client: Queryable,
  scheduleId: number,
  content: {
    title: string;
    description: string | null;
    type: string | null;
    primaryLanguage: Language;
    titleI18n: Record<string, string>;
    descriptionI18n: Record<string, string | null>;
    guestSpeakers: string[];
    speakerUserIds: number[];
  },
) {
  const { rows } = await client.query(
    `UPDATE schedule
        SET title = $2, description = $3, type = $4, primary_language = $5,
            title_i18n = $6, description_i18n = $7, guest_speakers = $8
      WHERE id = $1
      RETURNING ${SCHEDULE_COLUMNS}`,
    [
      scheduleId,
      content.title,
      content.description,
      content.type,
      content.primaryLanguage,
      content.titleI18n,
      content.descriptionI18n,
      content.guestSpeakers,
    ],
  );
  await replaceScheduleLinks(client, scheduleId, { speakerUserIds: content.speakerUserIds });
  await mirrorToLinkedActivity(client, scheduleId, serialize(rows[0]));
}

async function mirrorToLinkedActivity(
  client: Queryable,
  scheduleId: number,
  item: ReturnType<typeof serialize>,
): Promise<void> {
  await client.query(
    `UPDATE activities
          SET name = $2,
              description = $3,
              category = $4,
              requires_scan = $5,
              primary_language = $6,
              name_i18n = $7,
              description_i18n = $8
        WHERE schedule_id = $1`,
    [
      scheduleId,
      item.title,
      item.description,
      toActivityCategory(item.type),
      item.requiresScan,
      item.primaryLanguage,
      item.titleI18n,
      item.descriptionI18n,
    ],
  );
}

export async function deleteScheduleItem(actorId: number | null, id: number) {
  await withTransaction(async (client) => {
    // H25/H26: keep historical scan logs, but remove the linked activity from
    // scanner pickers before the foreign key clears its schedule reference.
    await client.query(
      `UPDATE activities SET category = 'archived', requires_scan = false WHERE schedule_id = $1`,
      [id],
    );
    await unplaceActivity(client, actorId, id);
    const { rows } = await client.query(
      `DELETE FROM schedule
        WHERE id = $1
        RETURNING ${SCHEDULE_COLUMNS}`,
      [id],
    );
    if (!rows[0])
      throw new NotFoundError("Schedule item not found", {
        id,
        code: ERROR_REASONS.SCHEDULE_ITEM_NOT_FOUND,
      });
    await audit(client, {
      actorId,
      entityType: "schedule",
      entityId: id,
      action: "delete",
      before: serialize(rows[0]),
    });
  });
  await emitScheduleChanged({ action: "delete", id });
  return { deleted: true as const };
}

/**
 * Merges translations into title_i18n/description_i18n (each locale entry
 * merged independently, so redoing English doesn't touch a manually-edited
 * Galician entry) and mirrors the result onto the linked activity row, same
 * as title/description already are in updateScheduleItem. Used both by the
 * manual "edit a translation" flow and by translateScheduleItem below.
 */
/** The write behind a translation save, for callers already holding a transaction. */
export async function applyScheduleTranslations(
  client: PoolClient,
  actorId: number | null,
  id: number,
  translations: ScheduleTranslations,
  /** The text that was translated: nothing is written if the item says something else by now. */
  source?: { title: string; description: string | null },
) {
  const current = await client.query(
    `SELECT ${SCHEDULE_COLUMNS} FROM schedule WHERE id = $1 FOR UPDATE`,
    [id],
  );
  if (!current.rows[0])
    throw new NotFoundError("Schedule item not found", {
      id,
      code: ERROR_REASONS.SCHEDULE_ITEM_NOT_FOUND,
    });
  const before = serialize(current.rows[0]);
  if (source && (before.title !== source.title || before.description !== source.description))
    return { plain: before, withLinks: await withLinks(client, before) };
  const nextTitleI18n = { ...before.titleI18n } as Record<string, string>;
  const nextDescriptionI18n = { ...before.descriptionI18n } as Record<string, string | null>;
  for (const [lang, translation] of Object.entries(translations) as [
    Language,
    ScheduleTranslation,
  ][]) {
    if (translation.title !== undefined) nextTitleI18n[lang] = translation.title;
    if (translation.description !== undefined) nextDescriptionI18n[lang] = translation.description;
  }
  const { rows } = await client.query(
    `UPDATE schedule SET title_i18n = $2, description_i18n = $3
        WHERE id = $1
        RETURNING ${SCHEDULE_COLUMNS}`,
    [id, nextTitleI18n, nextDescriptionI18n],
  );
  const after = serialize(rows[0]);
  await client.query(
    `UPDATE activities SET name_i18n = $2, description_i18n = $3 WHERE schedule_id = $1`,
    [id, after.titleI18n, after.descriptionI18n],
  );
  await copySlotToActivity(client, actorId, id);
  await audit(client, {
    actorId,
    entityType: "schedule",
    entityId: id,
    action: "update_translations",
    before: { titleI18n: before.titleI18n, descriptionI18n: before.descriptionI18n },
    after: { titleI18n: after.titleI18n, descriptionI18n: after.descriptionI18n },
  });
  return { plain: after, withLinks: await withLinks(client, after) };
}

export async function saveScheduleTranslations(
  actorId: number | null,
  id: number,
  translations: ScheduleTranslations,
  source?: { title: string; description: string | null },
) {
  const saved = await withTransaction((client) =>
    applyScheduleTranslations(client, actorId, id, translations, source),
  );
  await emitScheduleChanged({ action: "update", item: saved.plain });
  return saved.withLinks;
}

/**
 * Machine-translates arbitrary title+description content into `targets` via
 * the configured provider (H50's translate/ module), auto-detecting the
 * source language rather than trusting any stored/assumed one — staff can
 * type the primary content in whatever language actually comes naturally,
 * not just their account's. Pure: doesn't touch the database or require an
 * existing schedule item, so both the create and edit forms can call it
 * before (or instead of) saving. Callers are responsible for only requesting
 * targets that are actually still blank — this never "redoes" a locale that
 * already has translated text (mirrors announcements' "only fill languages
 * that are still empty" rule); saveScheduleTranslations persists whatever
 * comes back (or a hand-typed edit) unconditionally.
 */
export async function translateScheduleContent(
  content: { title: string; description?: string | null },
  targets: Language[],
): Promise<ScheduleTranslations> {
  const translated = await translateFields(
    { title: content.title, description: content.description ?? "" },
    "auto",
    targets,
  );
  const translations: ScheduleTranslations = {};
  for (const [lang, fields] of Object.entries(translated) as [
    Language,
    { title: string; description: string },
  ][]) {
    translations[lang] = { title: fields.title, description: fields.description || null };
  }
  return translations;
}

export async function setScheduleVisibility(
  actorId: number | null,
  ids: number[],
  visibility: "shown" | "hidden",
) {
  const result = await withTransaction(async (client) => {
    const before = await client.query(
      `SELECT id, visibility FROM schedule WHERE id = ANY($1::int[]) FOR UPDATE`,
      [ids],
    );
    const { rows } = await client.query(
      visibility === "shown"
        ? `UPDATE schedule SET visibility = $2
            WHERE id = ANY($1::int[])
          RETURNING id`
        : // Same spent-publish_at rule as updateScheduleItem: a due date left
          // over from an earlier reveal would have the publisher flip these
          // rows back to 'shown' on its next tick.
          `UPDATE schedule
              SET visibility = $2,
                  publish_at = CASE WHEN publish_at <= now() THEN NULL ELSE publish_at END
            WHERE id = ANY($1::int[])
          RETURNING id`,
      [ids, visibility],
    );
    await audit(client, {
      actorId,
      entityType: "schedule",
      entityId: `batch:${visibility}`,
      action: "set_visibility",
      before: { rows: before.rows },
      after: { ids, visibility, updated: rows.length },
    });
    return { ids: rows.map((r: { id: number }) => r.id), visibility, updated: rows.length };
  });
  await emitScheduleChanged({ action: "set_visibility", ...result });
  return result;
}

/** Bulk "schedule these hidden items to reveal at once" (H59). */
export async function setScheduleBulkPublishAt(
  actorId: number | null,
  ids: number[],
  publishAt: Date | null,
) {
  const result = await withTransaction(async (client) => {
    const before = await client.query(
      `SELECT id, publish_at FROM schedule WHERE id = ANY($1::int[]) FOR UPDATE`,
      [ids],
    );
    const { rows } = await client.query(
      `UPDATE schedule SET publish_at = $2 WHERE id = ANY($1::int[]) RETURNING id`,
      [ids, publishAt],
    );
    await audit(client, {
      actorId,
      entityType: "schedule",
      entityId: `batch:publish_at`,
      action: "set_publish_at",
      before: { rows: before.rows },
      after: { ids, publishAt, updated: rows.length },
    });
    return {
      ids: rows.map((r: { id: number }) => r.id),
      publishAt: publishAt ? publishAt.toISOString() : null,
      updated: rows.length,
    };
  });
  await emitScheduleChanged({ action: "set_publish_at", ...result });
  return result;
}

// ── H59: responsible person(s) ("owners") for a schedule item ──────────
// Modeled on the `sponsors` (enterprise members) join table, not
// `enterprise_judges` — a flat resource-to-users link, not scoped to a
// compound resource.

/**
 * One row can be either a real account (`userId` set, name/surname/email
 * from `users`) or a free-text name (`freeTextName` set, no account behind
 * it — an external vendor, a volunteer without a login) — never both,
 * enforced by the schedule_owners_exactly_one_identity constraint.
 */
export interface ScheduleOwner {
  id: number;
  scheduleId: number;
  userId: number | null;
  name: string | null;
  surname: string | null;
  email: string | null;
  freeTextName: string | null;
  assignedAt: string;
}

function serializeOwner(row: Record<string, unknown>): ScheduleOwner {
  return {
    id: Number(row.id),
    scheduleId: Number(row.schedule_id),
    userId: row.user_id == null ? null : Number(row.user_id),
    name: (row.name as string | null) ?? null,
    surname: (row.surname as string | null) ?? null,
    email: (row.email as string | null) ?? null,
    freeTextName: (row.free_text_name as string | null) ?? null,
    assignedAt: (row.assigned_at as Date).toISOString(),
  };
}

export interface OwnerCandidate {
  id: number;
  email: string;
  name: string | null;
  surname: string | null;
}

/**
 * Minimal account lookup for assigning a schedule item's responsible
 * person(s) (H59) — gated by SCHEDULE_MANAGE (the same capability that
 * governs the write), not the broad USERS_READ, mirroring
 * projects/service.ts's listProjectMemberCandidates. Someone who can manage
 * the program but isn't a general user-directory admin should still be
 * able to pick a colleague.
 */
export async function listScheduleOwnerCandidates(
  query: string,
  limit: number,
): Promise<OwnerCandidate[]> {
  const filter = likeTokens(query);
  const { rows } = await pool.query(
    `SELECT id, email, name, surname
       FROM users
      WHERE account_state = 'active' AND anonymized_at IS NULL
        AND ${matchesAllTokens("concat_ws(' ', email, name, surname)", "$1")}
      ORDER BY name ASC NULLS LAST, surname ASC NULLS LAST, email ASC
      LIMIT $2`,
    [filter, limit],
  );
  return rows;
}

export async function listScheduleOwners(scheduleId: number): Promise<ScheduleOwner[]> {
  const { rows } = await pool.query(
    `SELECT so.id, so.schedule_id, so.user_id, u.name, u.surname, u.email,
            so.free_text_name, so.assigned_at
      FROM schedule_owners so
       LEFT JOIN users u ON u.id = so.user_id
      WHERE so.schedule_id = $1
        AND (so.user_id IS NULL OR (u.account_state = 'active' AND u.anonymized_at IS NULL))
      ORDER BY COALESCE(u.name, so.free_text_name) NULLS LAST, u.email`,
    [scheduleId],
  );
  return rows.map(serializeOwner);
}

/**
 * Either `userId` (a real account) or `freeTextName` (an external name with
 * no login) — exactly one, matching schedule_owners_exactly_one_identity.
 */
export type ScheduleOwnerInput = { userId: number } | { freeTextName: string };

export async function addScheduleOwner(
  actorId: number | null,
  scheduleId: number,
  input: ScheduleOwnerInput,
): Promise<ScheduleOwner> {
  const { rows: scheduleRows } = await pool.query(`SELECT id FROM schedule WHERE id = $1`, [
    scheduleId,
  ]);
  if (!scheduleRows[0])
    throw new NotFoundError("Schedule item not found", {
      scheduleId,
      code: ERROR_REASONS.SCHEDULE_ITEM_NOT_FOUND,
    });

  if ("userId" in input) {
    const { userId } = input;
    const { rows: userRows } = await pool.query(
      `SELECT id FROM users WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL`,
      [userId],
    );
    if (!userRows[0]) throw new NotFoundError("User not found", { userId });

    const { rows: existing } = await pool.query(
      `SELECT id FROM schedule_owners WHERE schedule_id = $1 AND user_id = $2`,
      [scheduleId, userId],
    );
    if (existing[0]) {
      throw new ConflictError("User is already an owner of this schedule item", {
        scheduleId,
        userId,
      });
    }

    return withTransaction(async (client) => {
      const { rows: activeUserRows } = await client.query(
        `SELECT id FROM users
          WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
          FOR SHARE`,
        [userId],
      );
      if (!activeUserRows[0]) throw new NotFoundError("User not found", { userId });
      const { rows } = await client.query(
        `INSERT INTO schedule_owners (schedule_id, user_id, assigned_by)
         VALUES ($1, $2, $3)
         RETURNING id, schedule_id, user_id, assigned_at`,
        [scheduleId, userId, actorId],
      );
      const { rows: userRow } = await client.query(
        `SELECT name, surname, email FROM users
          WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL`,
        [userId],
      );
      const owner = serializeOwner({ ...rows[0], ...userRow[0] });
      await audit(client, {
        actorId,
        entityType: "schedule_owner",
        entityId: `${scheduleId}:${owner.id}`,
        action: "create",
        after: owner,
      });
      return owner;
    });
  }

  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO schedule_owners (schedule_id, free_text_name, assigned_by)
       VALUES ($1, $2, $3)
       RETURNING id, schedule_id, free_text_name, assigned_at`,
      [scheduleId, input.freeTextName, actorId],
    );
    const owner = serializeOwner(rows[0]);
    await audit(client, {
      actorId,
      entityType: "schedule_owner",
      entityId: `${scheduleId}:${owner.id}`,
      action: "create",
      after: owner,
    });
    return owner;
  });
}

export async function removeScheduleOwner(
  actorId: number | null,
  scheduleId: number,
  ownerId: number,
): Promise<void> {
  await withTransaction(async (client) => {
    const { rowCount } = await client.query(
      `DELETE FROM schedule_owners WHERE schedule_id = $1 AND id = $2`,
      [scheduleId, ownerId],
    );
    if (!rowCount) {
      throw new NotFoundError("Owner not found on this schedule item", {
        scheduleId,
        ownerId,
      });
    }
    await audit(client, {
      actorId,
      entityType: "schedule_owner",
      entityId: `${scheduleId}:${ownerId}`,
      action: "delete",
    });
  });
}

// ── H59: audience-aware read feed ───────────────────────────────────────
// One feed backs the public site, the staff management table, and the
// sponsor hub — the caller's audience is computed server-side and used to
// filter which live items come back, rather than parallel endpoints running
// variants of the same query.

export interface CallerScheduleAudience {
  /** Sees every item unconditionally, plus owners/contactNote/notes on all of them. */
  isStaff: boolean;
  /** The `role:<id>` tags of the publicly visible roles the caller holds; items without audience reach everyone. */
  audiences: Set<ScheduleAudience>;
}

/**
 * Staff (a caller holding SCHEDULE_READ or SCHEDULE_MANAGE) always sees
 * everything — never gated by the stored `audiences` set. Holding some other
 * capability is not enough: attendee roles carry self-service capabilities
 * (the Participant role holds `queue:status`, help desk requesters hold
 * `helpdesk:request`), so "any capability" leaked drafts, notes and owners to
 * hackers (H8, H59). Everyone else, anonymous visitors included, sees the
 * items without audience plus those naming a role they hold.
 */
export async function callerScheduleAudiences(
  context: AuthorizationContext,
): Promise<CallerScheduleAudience> {
  const userId = context.userId;
  if (userId == null) return { isStaff: false, audiences: new Set() };
  const [readsFullSchedule, roleTags] = await Promise.all([
    userHasAnyCapability(context, [CAPABILITIES.SCHEDULE_READ, CAPABILITIES.SCHEDULE_MANAGE]),
    roleAudienceTagsForUsers([userId]),
  ]);
  if (readsFullSchedule) return { isStaff: true, audiences: new Set() };
  return { isStaff: false, audiences: new Set(roleTags.get(userId) ?? []) };
}

/**
 * Bulk counterpart of {@link callerScheduleAudiences}'s attendee rule, for
 * the Live Activity worker (#966) and reminders: the role tags each active
 * account holds. The staff override is deliberately not applied: it exists so
 * staff can run the show, and would push every opted-in item onto every staff
 * device.
 */
export async function attendeeScheduleAudiencesForUsers(
  userIds: number[],
  db: Queryable = pool,
): Promise<Map<number, Set<ScheduleAudience>>> {
  const result = new Map<number, Set<ScheduleAudience>>();
  if (userIds.length === 0) return result;
  const { rows } = await db.query<{ id: number }>(
    `SELECT id FROM users
      WHERE id = ANY($1::int[]) AND account_state = 'active' AND anonymized_at IS NULL`,
    [userIds],
  );
  const roleTags = await roleAudienceTagsForUsers(userIds, db);
  for (const row of rows) result.set(row.id, new Set(roleTags.get(row.id) ?? []));
  return result;
}

/** True when an item reaches someone holding `held`: no audience means everyone. */
export function audienceReaches(
  itemAudiences: readonly string[],
  held: ReadonlySet<string> | undefined,
): boolean {
  return itemAudiences.length === 0 || itemAudiences.some((tag) => held?.has(tag) === true);
}

export interface AudienceScheduleItem {
  requiresScan: boolean;
  activityId: number | null;
  id: number;
  title: string;
  description: string | null;
  location: string | null;
  type: string | null;
  startsAt: string;
  endsAt: string;
  publishAt: string | null;
  /** Stored audience tags visible to this caller; staff receives the full set. */
  audiences: string[];
  /** Only populated when the caller shares a non-public audience with this item. */
  contactNote?: string | null;
  owners?: {
    id: number;
    userId: number | null;
    name: string | null;
    surname: string | null;
    freeTextName: string | null;
  }[];
  speakers: ScheduleSpeaker[];
  guestSpeakers: string[];
  enterprises: ScheduleEnterprise[];
  /** Staff-only free-form notes (the escaleta's "Observaciones"). */
  notes?: string | null;
  /** Staff-only — lets a staff client tell a draft/hidden item apart from a live one. */
  visibility?: "shown" | "hidden";
  /** Staff-only (H68): whether a company can claim the item, and which did. */
  sponsorSlot?: boolean;
  sponsorReference?: boolean;
  claimedBy?: { id: number; name: string } | null;
  /** Language `title`/`description` are authored in — every viewer gets this, to resolve their own fallback (English, then this). */
  primaryLanguage: Language;
  titleI18n: Record<string, string>;
  descriptionI18n: Record<string, string | null>;
}

function visibleAudienceTags(itemAudiences: Set<string>, caller: CallerScheduleAudience): string[] {
  if (caller.isStaff) return Array.from(itemAudiences);
  return Array.from(itemAudiences).filter((audience) =>
    caller.audiences.has(audience as ScheduleAudience),
  );
}

function projectForCaller(
  row: ScheduleRow,
  caller: CallerScheduleAudience,
  related: { owners: ScheduleOwner[]; links: ScheduleLinks },
  sponsorRoleId: number | null,
): AudienceScheduleItem {
  const itemAudiences = new Set(orNull<string[]>(row.audiences) ?? []);
  const sharesSponsorAudience =
    sponsorRoleId != null &&
    itemAudiences.has(`role:${sponsorRoleId}`) &&
    caller.audiences.has(`role:${sponsorRoleId}`);
  const base = {
    ...sharedFields(row),
    requiresScan: Boolean(row.requires_scan),
    activityId: row.activity_id == null ? null : Number(row.activity_id),
    // Non-sensitive categorization metadata lets a sponsor rep's client
    // pick out "sponsor-relevant" items from the general feed (H59), while
    // non-staff callers only receive tags from their own accessible set.
    audiences: visibleAudienceTags(itemAudiences, caller),
    ...related.links,
  };
  // Staff sees coordinators/contact/notes for every item, regardless of that
  // item's own audience tags. A sponsor rep gets coordinators and the contact
  // note for items explicitly tagged with the Sponsor role, and never the staff-internal notes.
  if (!caller.isStaff && !sharesSponsorAudience) return base;
  return {
    ...base,
    contactNote: orNull<string>(row.contact_note),
    owners: related.owners.map((o) => ({
      id: o.id,
      userId: o.userId,
      name: o.name,
      surname: o.surname,
      freeTextName: o.freeTextName,
    })),
    ...(caller.isStaff
      ? {
          notes: orNull<string>(row.notes),
          visibility: row.visibility as "shown" | "hidden",
          sponsorSlot: Boolean(row.sponsor_slot),
          sponsorReference: Boolean(row.sponsor_reference),
          claimedBy: claimedBy(row),
        }
      : {}),
  };
}

async function seededSponsorRoleId(): Promise<number | null> {
  const { rows } = await pool.query<{ id: number }>(
    `SELECT id FROM roles WHERE name = 'Sponsor' AND is_seeded AND deleted_at IS NULL LIMIT 1`,
  );
  return rows[0] ? Number(rows[0].id) : null;
}

export async function listScheduleForAudiences(
  caller: CallerScheduleAudience,
  /** Narrow to the items of one company: linked to it, or spoken at by one of its members. */
  filter: { enterpriseId?: number } = {},
): Promise<AudienceScheduleItem[]> {
  // Staff run the whole show, not just staff-tagged items, and not only the
  // *live* run-of-show either — an item still in draft (visibility='hidden')
  // or scheduled to reveal later is exactly what staff need to see and
  // prep, while it must stay invisible to everyone else (H59 follow-up: a
  // draft's own audience checkboxes shouldn't force staff to publish it just
  // to preview it on the run-of-show).
  const { rows } = await pool.query(
    `SELECT id, title, description, location, type, starts_at, ends_at, publish_at, requires_scan,
            (SELECT min(a.id) FROM activities a WHERE a.schedule_id = schedule.id AND a.requires_scan) AS activity_id,
            audiences, contact_note, notes, visibility, primary_language, title_i18n, description_i18n, guest_speakers,
            sponsor_slot, sponsor_reference, ${CLAIM_HOLDER}
       FROM schedule
      WHERE event_key = current_edition()
        AND ($2
         OR (
           visibility = 'shown'
           AND (publish_at IS NULL OR publish_at <= now())
           AND (cardinality(audiences) = 0 OR audiences && $1::text[])
         ))
        AND ($3::int IS NULL
         OR EXISTS (SELECT 1 FROM schedule_enterprises se
                     WHERE se.schedule_id = schedule.id AND se.enterprise_id = $3)
         OR EXISTS (SELECT 1 FROM schedule_speakers ss
                      JOIN sponsors sp ON sp.user_id = ss.user_id
                      JOIN users su ON su.id = ss.user_id
                       AND su.account_state = 'active' AND su.anonymized_at IS NULL
                     WHERE ss.schedule_id = schedule.id AND sp.enterprise_id = $3))
      ORDER BY starts_at ASC, id ASC`,
    [Array.from(caller.audiences), caller.isStaff, filter.enterpriseId ?? null],
  );
  const ids = rows.map((r: Record<string, unknown>) => Number(r.id));
  const [ownersByScheduleId, linksByScheduleId, sponsorRoleId] = await Promise.all([
    loadOwnersByScheduleId(ids),
    loadScheduleLinks(ids, caller.isStaff),
    seededSponsorRoleId(),
  ]);

  return rows.map((row: ScheduleRow) =>
    projectForCaller(
      row,
      caller,
      {
        owners: ownersByScheduleId.get(Number(row.id)) ?? [],
        links: linksByScheduleId.get(Number(row.id)) ?? NO_LINKS,
      },
      sponsorRoleId,
    ),
  );
}
