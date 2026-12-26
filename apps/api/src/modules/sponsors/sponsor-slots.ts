import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Language } from "@hackos/shared/locale";
import type { PoolClient } from "pg";
import { pool, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import type { AuthorizationContext } from "../../lib/capabilities.js";
import type { LocalizedContentSource } from "../../lib/localized-content.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../../runtime/errors.js";
import { readablePhotoUrls } from "../directory/photo-links.js";
import {
  applyScheduleUpdate,
  authoredContent,
  emitScheduleChanged,
  getUserLanguage,
  loadScheduleLinks,
  serialize,
  translationsFrom,
  writeSlotContent,
} from "../logistics/schedule.js";
import {
  copySlotToActivity,
  recordActivityVersion,
  unplaceActivity,
} from "../logistics/sponsor-activity-sync.js";
import { listEnterprises } from "./service.js";

const DEFAULT_CLAIM_LIMIT = 1;

export interface ActivityFields {
  title?: string;
  description?: string | null;
  type?: string;
  guestSpeakers?: string[];
  speakerUserIds?: number[];
  /** H68 */
  scheduleId?: number;
}

interface ActivityRow {
  id: number;
  enterprise_id: number;
  schedule_id: number | null;
  title: string;
  description: string | null;
  type: string | null;
  primary_language: Language;
  title_i18n: Record<string, string>;
  description_i18n: Record<string, string | null>;
  guest_speakers: string[];
  speaker_user_ids: number[];
}

export async function getClaimLimit(db: PoolClient | typeof pool = pool): Promise<number> {
  const { rows } = await db.query<{ claim_limit: number }>(
    `SELECT claim_limit FROM sponsor_slot_settings WHERE event_key = current_edition()`,
  );
  return rows[0]?.claim_limit ?? DEFAULT_CLAIM_LIMIT;
}

/** H68 */
export async function getEnterpriseClaimLimit(
  db: PoolClient | typeof pool,
  enterpriseId: number,
): Promise<number> {
  const { rows } = await db.query<{ slot_claim_limit: number | null }>(
    `SELECT slot_claim_limit FROM enterprises WHERE id = $1`,
    [enterpriseId],
  );
  return rows[0]?.slot_claim_limit ?? (await getClaimLimit(db));
}

/** Slots staff gave the company do not count towards its cap. */
const COUNTS_AS_CLAIM = `COALESCE((slot_template->>'staffAssigned')::boolean, false) = false`;

async function countClaims(db: PoolClient | typeof pool, enterpriseId: number): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM schedule
      WHERE claimed_enterprise_id = $1 AND event_key = current_edition()
        AND ${COUNTS_AS_CLAIM}`,
    [enterpriseId],
  );
  return rows[0]?.n ?? 0;
}

export async function listCompanyClaimLimits() {
  const { rows } = await pool.query<{ id: number; name: string; claimLimit: number | null }>(
    `SELECT id, name, slot_claim_limit AS "claimLimit"
       FROM enterprises WHERE event_key = current_edition() ORDER BY name, id`,
  );
  return { companies: rows };
}

export async function setCompanyClaimLimit(
  actorId: number,
  enterpriseId: number,
  claimLimit: number | null,
) {
  return withTransaction(async (client) => {
    const { rows } = await client.query<{ slot_claim_limit: number | null }>(
      `SELECT slot_claim_limit FROM enterprises
        WHERE id = $1 AND event_key = current_edition() FOR UPDATE`,
      [enterpriseId],
    );
    if (!rows[0]) throw new NotFoundError("Company not found", { id: enterpriseId });
    await client.query(`UPDATE enterprises SET slot_claim_limit = $2 WHERE id = $1`, [
      enterpriseId,
      claimLimit,
    ]);
    await audit(client, {
      actorId,
      entityType: "enterprise",
      entityId: enterpriseId,
      action: "slot_claim_limit",
      before: { claimLimit: rows[0].slot_claim_limit },
      after: { claimLimit },
    });
    return { id: enterpriseId, claimLimit };
  });
}

export async function setClaimLimit(actorId: number, claimLimit: number) {
  return withTransaction(async (client) => {
    const before = await getClaimLimit(client);
    await client.query(
      `INSERT INTO sponsor_slot_settings (claim_limit) VALUES ($1)
       ON CONFLICT (event_key) DO UPDATE SET claim_limit = excluded.claim_limit`,
      [claimLimit],
    );
    await audit(client, {
      actorId,
      entityType: "sponsor_slot_settings",
      entityId: "claim_limit",
      action: "update",
      before: { claimLimit: before },
      after: { claimLimit },
    });
    return { claimLimit };
  });
}

async function speakerNames(ids: number[]) {
  if (ids.length === 0) return new Map<number, string>();
  const { rows } = await pool.query<{ id: number; name: string }>(
    `SELECT id, COALESCE(NULLIF(concat_ws(' ', name, surname), ''), email) AS name
       FROM users WHERE id = ANY($1::int[])`,
    [ids],
  );
  return new Map(rows.map((row) => [row.id, row.name]));
}

async function readActivities(enterpriseIds: number[]) {
  const { rows } = await pool.query<ActivityRow>(
    `SELECT * FROM sponsor_activities
      WHERE enterprise_id = ANY($1::int[]) AND event_key = current_edition()
      ORDER BY id`,
    [enterpriseIds],
  );
  const names = await speakerNames(rows.flatMap((row) => row.speaker_user_ids));
  return rows.map((row) => ({
    id: row.id,
    enterpriseId: row.enterprise_id,
    scheduleId: row.schedule_id,
    title: row.title,
    description: row.description,
    type: row.type,
    primaryLanguage: row.primary_language,
    titleI18n: row.title_i18n,
    descriptionI18n: row.description_i18n,
    guestSpeakers: row.guest_speakers,
    speakers: row.speaker_user_ids.map((userId) => ({
      userId,
      name: names.get(userId) ?? String(userId),
    })),
  }));
}

export async function listActivities(enterpriseId: number) {
  return { activities: await readActivities([enterpriseId]) };
}

/**
 * H71: speakers travel as names, never as accounts. Excluding only `viewing` exposes nothing a
 * representative could not already read. A talk without a slot is a draft, private to its company
 * and the organisation (H69).
 */
export async function listOtherCompanyActivities(userId: number, viewing?: number) {
  const { rows: own } = await pool.query<{ enterprise_id: number }>(
    `SELECT enterprise_id FROM sponsors WHERE user_id = $1`,
    [userId],
  );
  const mine = new Set(viewing ? [viewing] : own.map((row) => row.enterprise_id));
  const others = new Map(
    (await listEnterprises(userId))
      .map((row) => [Number(row.id), String(row.name)] as const)
      .filter(([id]) => !mine.has(id)),
  );
  const activities = (await readActivities([...others.keys()])).filter(
    (activity) => activity.scheduleId !== null,
  );
  return {
    activities: activities.map(({ enterpriseId, speakers, guestSpeakers, ...activity }) => ({
      ...activity,
      speakers: [],
      guestSpeakers: [...speakers.map((speaker) => speaker.name), ...guestSpeakers],
      enterprise: { id: enterpriseId, name: others.get(enterpriseId) ?? "" },
    })),
  };
}

/** H68 */
async function readSlots(reads: (holderId: number | null) => boolean) {
  const { rows } = await pool.query(
    `SELECT s.*, e.name AS claimed_name,
            (SELECT a.id FROM sponsor_activities a WHERE a.schedule_id = s.id) AS activity_id
       FROM schedule s
       LEFT JOIN enterprises e ON e.id = s.claimed_enterprise_id
      WHERE s.sponsor_slot AND s.event_key = current_edition()
      ORDER BY s.starts_at, s.id`,
  );
  const readable = (row: Record<string, unknown>) =>
    reads(row.claimed_enterprise_id === null ? null : Number(row.claimed_enterprise_id));
  const links = await loadScheduleLinks(
    rows.filter(readable).map((row) => Number(row.id)),
    true,
  );
  return rows.map((row) => {
    const item = serialize(row);
    const slot = {
      id: item.id,
      startsAt: item.startsAt,
      endsAt: item.endsAt,
      location: item.location,
      locationI18n: item.locationI18n,
      claimedBy:
        row.claimed_enterprise_id === null
          ? null
          : { id: Number(row.claimed_enterprise_id), name: String(row.claimed_name) },
    };
    if (!readable(row)) return { ...slot, content: null };
    return {
      ...slot,
      content: {
        activityId: row.activity_id === null ? null : Number(row.activity_id),
        title: item.title,
        description: item.description,
        type: item.type,
        primaryLanguage: item.primaryLanguage,
        titleI18n: item.titleI18n,
        descriptionI18n: item.descriptionI18n,
        guestSpeakers: item.guestSpeakers,
        speakers: (links.get(item.id)?.speakers ?? []).map((s) => ({
          userId: s.userId,
          name: s.name,
        })),
      },
    };
  });
}

async function readReferences() {
  // A company must never read a draft or audience-restricted entry.
  const { rows: referenceRows } = await pool.query(
    `SELECT id, title, description, location, location_i18n, type, starts_at, ends_at, primary_language, title_i18n, description_i18n
       FROM schedule
      WHERE sponsor_reference AND event_key = current_edition()
        AND visibility = 'shown'
        AND (publish_at IS NULL OR publish_at <= now())
        AND cardinality(audiences) = 0
      ORDER BY starts_at, id`,
  );
  return referenceRows.map((row) => ({
    id: Number(row.id),
    title: String(row.title),
    description: (row.description as string | null) ?? null,
    type: (row.type as string | null) ?? null,
    location: (row.location as string | null) ?? null,
    locationI18n: row.location_i18n ?? null,
    startsAt: (row.starts_at as Date).toISOString(),
    endsAt: (row.ends_at as Date).toISOString(),
    primaryLanguage: row.primary_language,
    titleI18n: row.title_i18n ?? {},
    descriptionI18n: row.description_i18n ?? {},
  }));
}

interface TalkCompany {
  id: number;
  name: string;
  representatives: { userId: number; name: string }[];
  claimsLeft: number;
  talksLeft: number;
}

async function readTalkCompanies(enterpriseIds: number[]): Promise<TalkCompany[]> {
  const { rows } = await pool.query<TalkCompany>(
    `SELECT e.id, e.name,
            GREATEST(0, COALESCE(e.slot_claim_limit, $2) - (
              SELECT count(*) FROM schedule s
               WHERE s.claimed_enterprise_id = e.id AND s.event_key = current_edition()
                 AND ${COUNTS_AS_CLAIM}))::int AS "claimsLeft",
            GREATEST(0, COALESCE(e.slot_claim_limit, $2) + (
              SELECT count(*) FROM schedule s
               WHERE s.claimed_enterprise_id = e.id AND s.event_key = current_edition()
                 AND NOT (${COUNTS_AS_CLAIM})) - (
              SELECT count(*) FROM sponsor_activities a
               WHERE a.enterprise_id = e.id AND a.event_key = current_edition()))::int AS "talksLeft",
            COALESCE((
              SELECT jsonb_agg(jsonb_build_object('userId', r.id, 'name', r.name)
                               ORDER BY r.name, r.id)
                FROM (SELECT u.id,
                             COALESCE(NULLIF(concat_ws(' ', u.name, u.surname), ''), u.email) AS name
                        FROM sponsors sp
                        JOIN users u ON u.id = sp.user_id
                         AND u.account_state = 'active' AND u.anonymized_at IS NULL
                       WHERE sp.enterprise_id = e.id) r), '[]'::jsonb) AS representatives
       FROM enterprises e
      WHERE e.id = ANY($1::int[])
      ORDER BY e.name, e.id`,
    [enterpriseIds, await getClaimLimit()],
  );
  return rows;
}

/** H68 */
export async function listSlotsForEnterprise(enterpriseId: number) {
  const [slots, references, companies] = await Promise.all([
    readSlots((holderId) => holderId === null || holderId === enterpriseId),
    readReferences(),
    readTalkCompanies([enterpriseId]),
  ]);
  return {
    representatives: companies[0]?.representatives ?? [],
    claimsLeft: companies[0]?.claimsLeft ?? 0,
    talksLeft: companies[0]?.talksLeft ?? 0,
    references,
    slots,
  };
}

/** H68, H69 */
export async function listSponsorProgramme(
  actorId: number,
  { editsTalks, assignsSlots }: { editsTalks: boolean; assignsSlots: boolean },
) {
  const enterprises = new Map(
    (await listEnterprises(actorId)).map((row) => [Number(row.id), String(row.name)]),
  );
  const [slots, references, activities, companies] = await Promise.all([
    readSlots((holderId) => holderId === null || enterprises.has(holderId)),
    readReferences(),
    readActivities([...enterprises.keys()]),
    editsTalks ? readTalkCompanies([...enterprises.keys()]) : [],
  ]);
  return {
    companies: companies.map((company) => ({
      ...company,
      claimsLeft: assignsSlots ? null : company.claimsLeft,
    })),
    references,
    slots,
    activities: activities.map(({ enterpriseId, ...activity }) => ({
      ...activity,
      enterprise: { id: enterpriseId, name: enterprises.get(enterpriseId) ?? "" },
    })),
  };
}

/**
 * Locks are always taken in the order company, slot, activity; the company lock keeps its claim
 * limit across slots.
 */
async function lockEnterprise(client: PoolClient, enterpriseId: number) {
  await client.query(`SELECT 1 FROM enterprises WHERE id = $1 FOR NO KEY UPDATE`, [enterpriseId]);
}

async function lockScheduleItem(client: PoolClient, scheduleId: number) {
  const { rows } = await client.query(
    `SELECT * FROM schedule WHERE id = $1 AND event_key = current_edition() FOR UPDATE`,
    [scheduleId],
  );
  if (!rows[0])
    throw new NotFoundError("Slot not found", {
      id: scheduleId,
      code: ERROR_REASONS.SPONSOR_SLOT_NOT_FOUND,
    });
  return rows[0] as Record<string, unknown>;
}

async function lockSlot(client: PoolClient, scheduleId: number) {
  const slot = await lockScheduleItem(client, scheduleId);
  if (!slot.sponsor_slot)
    throw new NotFoundError("Slot not found", {
      id: scheduleId,
      code: ERROR_REASONS.SPONSOR_SLOT_NOT_FOUND,
    });
  return slot;
}

async function lockActivity(client: PoolClient, enterpriseId: number, activityId: number) {
  const { rows } = await client.query<ActivityRow>(
    `SELECT * FROM sponsor_activities
      WHERE id = $1 AND enterprise_id = $2 AND event_key = current_edition()
      FOR UPDATE`,
    [activityId, enterpriseId],
  );
  if (!rows[0])
    throw new NotFoundError("Activity not found", {
      id: activityId,
      code: ERROR_REASONS.SPONSOR_ACTIVITY_NOT_FOUND,
    });
  return rows[0];
}

/** H69 */
function assertHeldBy(slot: Record<string, unknown>, enterpriseId: number) {
  if (slot.claimed_enterprise_id !== enterpriseId)
    throw new ForbiddenError("Your company does not hold this slot", {
      code: ERROR_REASONS.SPONSOR_SLOT_NOT_YOURS,
    });
}

async function assertOwnSpeakers(
  client: PoolClient,
  enterpriseId: number,
  requested: number[] | undefined,
  current: number[],
) {
  if (!requested?.length) return;
  const { rows } = await client.query<{ user_id: number }>(
    `SELECT s.user_id FROM sponsors s
       JOIN users u ON u.id = s.user_id AND u.account_state = 'active' AND u.anonymized_at IS NULL
      WHERE s.enterprise_id = $1`,
    [enterpriseId],
  );
  const allowed = new Set([...rows.map((r) => r.user_id), ...current]);
  if (requested.some((id) => !allowed.has(id)))
    throw new ForbiddenError("Speakers with an account must belong to your company", {
      code: ERROR_REASONS.SPONSOR_SLOT_SPEAKER_OUTSIDE,
    });
}

async function placeActivity(
  client: PoolClient,
  actorId: number,
  enterpriseId: number,
  slot: Record<string, unknown>,
  activityId: number,
) {
  const scheduleId = Number(slot.id);
  const activity = await lockActivity(client, enterpriseId, activityId);
  if (activity.schedule_id === scheduleId) return;
  if (activity.schedule_id !== null)
    throw new ConflictError("The activity is already in another slot", {
      code: ERROR_REASONS.SPONSOR_ACTIVITY_PLACED,
    });
  await client.query(
    `UPDATE schedule
        SET slot_template = slot_template || jsonb_build_object('content', jsonb_build_object(
              'title', title, 'description', description, 'type', type,
              'primaryLanguage', primary_language, 'titleI18n', title_i18n,
              'descriptionI18n', description_i18n, 'guestSpeakers', to_jsonb(guest_speakers),
              'speakerUserIds', to_jsonb(ARRAY(SELECT user_id FROM schedule_speakers
                                     WHERE schedule_id = $1 ORDER BY position, user_id))))
      WHERE id = $1 AND NOT slot_template ? 'content'`,
    [scheduleId],
  );
  await unplaceActivity(client, actorId, scheduleId);
  await writeSlotContent(client, scheduleId, {
    title: activity.title,
    description: activity.description,
    type: activity.type ?? (slot.type as string | null),
    primaryLanguage: activity.primary_language,
    titleI18n: activity.title_i18n,
    descriptionI18n: activity.description_i18n,
    guestSpeakers: activity.guest_speakers,
    speakerUserIds: activity.speaker_user_ids,
  });
  await client.query(`UPDATE sponsor_activities SET schedule_id = $2 WHERE id = $1`, [
    activityId,
    scheduleId,
  ]);
  await copySlotToActivity(client, actorId, scheduleId);
  await recordActivityVersion(client, actorId, activityId, "place");
  await audit(client, {
    actorId,
    entityType: "schedule",
    entityId: scheduleId,
    action: "slot_place",
    after: { enterpriseId, activityId },
  });
}

async function broadcastSlot(scheduleId: number) {
  const { rows } = await pool.query(`SELECT * FROM schedule WHERE id = $1`, [scheduleId]);
  if (rows[0]) await emitScheduleChanged({ action: "update", item: serialize(rows[0]) });
}

async function claimLocked(
  client: PoolClient,
  actorId: number,
  enterpriseId: number,
  slot: Record<string, unknown>,
  {
    staffAssigned = false,
    limited = !staffAssigned,
  }: { staffAssigned?: boolean; limited?: boolean } = {},
) {
  const scheduleId = Number(slot.id);
  if (slot.claimed_enterprise_id !== enterpriseId) {
    if (slot.claimed_enterprise_id !== null)
      throw new ConflictError("Another company already claimed this slot", {
        code: ERROR_REASONS.SPONSOR_SLOT_TAKEN,
      });
    if (limited) {
      const limit = await getEnterpriseClaimLimit(client, enterpriseId);
      if ((await countClaims(client, enterpriseId)) >= limit)
        throw new ConflictError("Your company has no slots left to claim", {
          code: ERROR_REASONS.SPONSOR_SLOT_LIMIT,
          claimLimit: limit,
        });
    }
    await client.query(
      `UPDATE schedule
            SET claimed_enterprise_id = $2,
                slot_template = jsonb_build_object('linkedBefore', EXISTS (
                  SELECT 1 FROM schedule_enterprises
                   WHERE schedule_id = $1 AND enterprise_id = $2), 'staffAssigned', $3::boolean)
          WHERE id = $1`,
      [scheduleId, enterpriseId, staffAssigned],
    );
    await client.query(
      `INSERT INTO schedule_enterprises (schedule_id, enterprise_id, position)
         SELECT $1, $2, COALESCE(max(position) + 1, 0)
           FROM schedule_enterprises WHERE schedule_id = $1
         ON CONFLICT DO NOTHING`,
      [scheduleId, enterpriseId],
    );
    await audit(client, {
      actorId,
      entityType: "schedule",
      entityId: scheduleId,
      action: "slot_claim",
      after: { enterpriseId },
    });
  }
}

export async function claimSlot(
  actorId: number,
  enterpriseId: number,
  scheduleId: number,
  activityId?: number,
  staffAssigned = false,
) {
  await withTransaction(async (client) => {
    await lockEnterprise(client, enterpriseId);
    const slot = await lockSlot(client, scheduleId);
    await claimLocked(client, actorId, enterpriseId, slot, { staffAssigned });
    if (activityId !== undefined)
      await placeActivity(client, actorId, enterpriseId, slot, activityId);
  });
  await broadcastSlot(scheduleId);
  return { id: scheduleId };
}

export async function placeInSlot(
  actorId: number,
  enterpriseId: number,
  scheduleId: number,
  activityId: number,
) {
  await withTransaction(async (client) => {
    await lockEnterprise(client, enterpriseId);
    const slot = await lockScheduleItem(client, scheduleId);
    assertHeldBy(slot, enterpriseId);
    await placeActivity(client, actorId, enterpriseId, slot, activityId);
  });
  await broadcastSlot(scheduleId);
  return { id: scheduleId };
}

async function releaseLocked(client: PoolClient, actorId: number, slot: Record<string, unknown>) {
  const scheduleId = Number(slot.id);
  const holder = slot.claimed_enterprise_id as number | null;
  if (holder === null) return;
  const template = slot.slot_template as {
    linkedBefore: boolean;
    content?: Parameters<typeof writeSlotContent>[2];
  };
  await unplaceActivity(client, actorId, scheduleId);
  if (template.content) await writeSlotContent(client, scheduleId, template.content);
  if (!template.linkedBefore)
    await client.query(
      `DELETE FROM schedule_enterprises WHERE schedule_id = $1 AND enterprise_id = $2`,
      [scheduleId, holder],
    );
  await client.query(
    `UPDATE schedule SET claimed_enterprise_id = NULL, slot_template = NULL WHERE id = $1`,
    [scheduleId],
  );
  await audit(client, {
    actorId,
    entityType: "schedule",
    entityId: scheduleId,
    action: "slot_release",
    before: { enterpriseId: holder },
  });
}

/** A null `enterpriseId` is the organisation releasing the slot. */
export async function releaseSlot(
  actorId: number,
  scheduleId: number,
  enterpriseId: number | null,
) {
  await withTransaction(async (client) => {
    if (enterpriseId !== null) await lockEnterprise(client, enterpriseId);
    const slot = await lockScheduleItem(client, scheduleId);
    if (enterpriseId !== null) assertHeldBy(slot, enterpriseId);
    await releaseLocked(client, actorId, slot);
  });
  await broadcastSlot(scheduleId);
  return { id: scheduleId };
}

type SlotContent = Parameters<typeof writeSlotContent>[2];

export async function assignmentOptions(scheduleId: number, context: AuthorizationContext) {
  const { rows: slots } = await pool.query<{ slot_template: { content?: SlotContent } | null }>(
    `SELECT slot_template FROM schedule WHERE id = $1 AND sponsor_slot AND event_key = current_edition()`,
    [scheduleId],
  );
  if (!slots[0])
    throw new NotFoundError("Slot not found", {
      id: scheduleId,
      code: ERROR_REASONS.SPONSOR_SLOT_NOT_FOUND,
    });
  const [{ rows: companies }, { rows: activities }] = await Promise.all([
    pool.query<{ id: number; name: string }>(
      `SELECT id, name FROM enterprises
        WHERE event_key = current_edition() AND visibility = 'visible'
        ORDER BY name, id`,
    ),
    pool.query<ActivityRow & { enterprise_id: number }>(
      `SELECT * FROM sponsor_activities
        WHERE event_key = current_edition() AND (schedule_id IS NULL OR schedule_id = $1)
        ORDER BY id`,
      [scheduleId],
    ),
  ]);
  const empty = slots[0].slot_template?.content ?? null;
  const speakerIds = [
    ...activities.flatMap((row) => row.speaker_user_ids),
    ...(empty?.speakerUserIds ?? []),
  ];
  const [names, photoUrls] = await Promise.all([
    speakerNames(speakerIds),
    readablePhotoUrls(context, speakerIds),
  ]);
  const speakers = (ids: number[]) =>
    ids.map((userId) => ({
      userId,
      name: names.get(userId) ?? String(userId),
      photoUrl: photoUrls.get(userId) ?? null,
    }));
  return {
    companies: companies.map((company) => ({
      ...company,
      activities: activities
        .filter((row) => row.enterprise_id === company.id)
        .map((row) => ({
          id: row.id,
          title: row.title,
          scheduleId: row.schedule_id,
          content: {
            title: row.title,
            description: row.description,
            type: row.type,
            primaryLanguage: row.primary_language,
            titleI18n: row.title_i18n,
            descriptionI18n: row.description_i18n,
            guestSpeakers: row.guest_speakers,
            speakers: speakers(row.speaker_user_ids),
          },
        })),
    })),
    emptyContent: empty && { ...empty, speakers: speakers(empty.speakerUserIds) },
  };
}

const assignmentRetry = Symbol("assignmentRetry");
export async function assignSlot(
  actorId: number,
  scheduleId: number,
  enterpriseId: number | null,
  activityId?: number | null,
) {
  for (;;) {
    try {
      await withTransaction(async (client) => {
        const { rows } = await client.query<{ claimed_enterprise_id: number | null }>(
          `SELECT claimed_enterprise_id FROM schedule WHERE id = $1 AND event_key = current_edition()`,
          [scheduleId],
        );
        if (!rows[0])
          throw new NotFoundError("Slot not found", {
            id: scheduleId,
            code: ERROR_REASONS.SPONSOR_SLOT_NOT_FOUND,
          });
        const holder = rows[0].claimed_enterprise_id;
        for (const id of [
          ...new Set([holder, enterpriseId].filter((v): v is number => v !== null)),
        ].sort((a, b) => a - b))
          await lockEnterprise(client, id);
        if (enterpriseId !== null) {
          const { rows: companies } = await client.query(
            `SELECT id FROM enterprises WHERE id = $1 AND event_key = current_edition() AND visibility = 'visible'`,
            [enterpriseId],
          );
          if (!companies[0]) throw new NotFoundError("Company not found", { id: enterpriseId });
        }
        const slot = await lockSlot(client, scheduleId);
        if (slot.claimed_enterprise_id !== holder) throw assignmentRetry;
        if (enterpriseId === null || holder !== enterpriseId) {
          await releaseLocked(client, actorId, slot);
          slot.claimed_enterprise_id = null;
        }
        if (enterpriseId !== null) {
          await claimLocked(client, actorId, enterpriseId, slot, { staffAssigned: true });
          if (holder === enterpriseId) {
            await client.query(
              `UPDATE schedule SET slot_template = slot_template || jsonb_build_object('staffAssigned', true) WHERE id = $1`,
              [scheduleId],
            );
            await audit(client, {
              actorId,
              entityType: "schedule",
              entityId: scheduleId,
              action: "slot_assign",
              after: { enterpriseId, activityId: activityId ?? null },
            });
          }
          if (activityId != null)
            await placeActivity(client, actorId, enterpriseId, slot, activityId);
          else if (activityId === null && holder === enterpriseId) {
            await releaseLocked(client, actorId, slot);
            slot.claimed_enterprise_id = null;
            await claimLocked(client, actorId, enterpriseId, slot, { staffAssigned: true });
          }
        }
      });
      break;
    } catch (error) {
      if (error !== assignmentRetry) throw error;
    }
  }
  await broadcastSlot(scheduleId);
  return { id: scheduleId };
}

/** A company has as many talks as slots it can hold: its cap plus those staff gave it (H68). */
async function assertWithinTalkLimit(client: PoolClient, enterpriseId: number) {
  const limit = await getEnterpriseClaimLimit(client, enterpriseId);
  const { rows } = await client.query<{ talks: number; given: number }>(
    `SELECT (SELECT count(*)::int FROM sponsor_activities
              WHERE enterprise_id = $1 AND event_key = current_edition()) AS talks,
            (SELECT count(*)::int FROM schedule
              WHERE claimed_enterprise_id = $1 AND event_key = current_edition()
                AND NOT (${COUNTS_AS_CLAIM})) AS given`,
    [enterpriseId],
  );
  const { talks, given } = rows[0] as { talks: number; given: number };
  if (talks > limit + given)
    throw new ConflictError("The company already has as many activities as slots it can hold", {
      code: ERROR_REASONS.SPONSOR_ACTIVITY_LIMIT,
      claimLimit: limit,
    });
}

export async function createActivity(
  actorId: number,
  enterpriseId: number,
  input: ActivityFields & { title: string; titleLanguage?: Language },
  staffAssigned = false,
) {
  // H50: released clients say nothing, so their account language is assumed.
  const language = input.titleLanguage ?? (await getUserLanguage(actorId));
  const id = await withTransaction(async (client) => {
    await lockEnterprise(client, enterpriseId);
    const slot = input.scheduleId === undefined ? null : await lockSlot(client, input.scheduleId);
    await assertOwnSpeakers(client, enterpriseId, input.speakerUserIds, []);
    const { rows } = await client.query<ActivityRow>(
      `INSERT INTO sponsor_activities
         (enterprise_id, title, description, type, primary_language, guest_speakers, speaker_user_ids)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        enterpriseId,
        input.title,
        input.description ?? null,
        input.type ?? null,
        language,
        input.guestSpeakers ?? [],
        [...new Set(input.speakerUserIds)],
      ],
    );
    const activity = rows[0] as ActivityRow;
    await recordActivityVersion(client, actorId, activity.id, "create");
    await audit(client, {
      actorId,
      entityType: "sponsor_activity",
      entityId: activity.id,
      action: "create",
      after: activity,
    });
    if (slot) {
      await claimLocked(client, actorId, enterpriseId, slot, { staffAssigned });
      await placeActivity(client, actorId, enterpriseId, slot, activity.id);
    }
    await assertWithinTalkLimit(client, enterpriseId);
    return activity.id;
  });
  if (input.scheduleId !== undefined) await broadcastSlot(input.scheduleId);
  return { id };
}

export async function updateActivity(
  actorId: number,
  enterpriseId: number,
  activityId: number,
  { scheduleId, ...patch }: ActivityFields,
  staffAssigned = false,
) {
  const changed = await withTransaction(async (client) => {
    await lockEnterprise(client, enterpriseId);
    const { rows: peek } = await client.query<{ schedule_id: number | null }>(
      `SELECT schedule_id FROM sponsor_activities WHERE id = $1 AND enterprise_id = $2`,
      [activityId, enterpriseId],
    );
    const from = peek[0]?.schedule_id ?? null;
    const to = scheduleId === undefined || scheduleId === from ? null : scheduleId;
    // Two companies trading slots lock both in the same order.
    const slots = new Map<number, Record<string, unknown>>();
    for (const id of [from, to].filter((v) => v !== null).sort((a, b) => a - b))
      slots.set(id, await (id === to ? lockSlot : lockScheduleItem)(client, id));
    const before = await lockActivity(client, enterpriseId, activityId);
    const current = before.schedule_id === null ? undefined : slots.get(before.schedule_id);
    const target = to === null ? undefined : slots.get(to);
    await assertOwnSpeakers(client, enterpriseId, patch.speakerUserIds, before.speaker_user_ids);
    const retitled = patch.title !== undefined && patch.title !== before.title;
    const redescribed = patch.description !== undefined && patch.description !== before.description;

    if (current) assertHeldBy(current, enterpriseId);
    if (current && target) await releaseLocked(client, actorId, current);

    if (current && !target) {
      await applyScheduleUpdate(
        client,
        actorId,
        Number(current.id),
        { ...patch, titleLanguage: before.primary_language },
        [...(retitled ? ["title" as const] : []), ...(redescribed ? ["description" as const] : [])],
      );
    } else {
      const { rowCount } = await client.query(
        `UPDATE sponsor_activities
            SET title = $2, description = $3, type = $4, guest_speakers = $5,
                speaker_user_ids = $6, title_i18n = $7, description_i18n = $8
          WHERE id = $1
            AND (title, description, type, guest_speakers, speaker_user_ids)
                IS DISTINCT FROM ($2, $3, $4, $5::text[], $6::int[])`,
        [
          activityId,
          patch.title ?? before.title,
          patch.description === undefined ? before.description : patch.description,
          patch.type ?? before.type,
          patch.guestSpeakers ?? before.guest_speakers,
          patch.speakerUserIds ? [...new Set(patch.speakerUserIds)] : before.speaker_user_ids,
          retitled ? {} : before.title_i18n,
          redescribed ? {} : before.description_i18n,
        ],
      );
      if (rowCount) await recordActivityVersion(client, actorId, activityId, "edit");
    }

    if (target) {
      // A swap leaves the count unchanged, so the cap does not apply and the slot stays as counted.
      const template = current?.slot_template as { staffAssigned?: boolean } | undefined;
      await claimLocked(
        client,
        actorId,
        enterpriseId,
        target,
        current
          ? { staffAssigned: template?.staffAssigned ?? false, limited: false }
          : { staffAssigned },
      );
      await placeActivity(client, actorId, enterpriseId, target, activityId);
    }
    const after = await lockActivity(client, enterpriseId, activityId);
    await audit(client, {
      actorId,
      entityType: "sponsor_activity",
      entityId: activityId,
      action: "update",
      before,
      after,
    });
    return [...slots.keys()];
  });
  for (const id of changed) await broadcastSlot(id);
  return { id: activityId };
}

export async function deleteActivity(actorId: number, enterpriseId: number, activityId: number) {
  await withTransaction(async (client) => {
    await lockEnterprise(client, enterpriseId);
    const before = await lockActivity(client, enterpriseId, activityId);
    if (before.schedule_id !== null)
      throw new ConflictError("Release the slot or swap the activity before deleting it", {
        code: ERROR_REASONS.SPONSOR_ACTIVITY_PLACED,
      });
    await client.query(`DELETE FROM sponsor_activities WHERE id = $1`, [activityId]);
    await audit(client, {
      actorId,
      entityType: "sponsor_activity",
      entityId: activityId,
      action: "delete",
      before,
    });
  });
  return { deleted: true as const };
}

/** H69: a placed activity mirrors its schedule item, whose texts are translated there. */
export const sponsorActivityTexts: LocalizedContentSource = {
  type: "sponsor_activity",
  detectSource: true,
  async list(db) {
    const { rows } = await db.query<ActivityRow>(
      `SELECT * FROM sponsor_activities
        WHERE event_key = current_edition() AND schedule_id IS NULL ORDER BY id`,
    );
    return rows.map((row) => ({
      id: String(row.id),
      label: row.title,
      content: authoredContent({ ...row }),
    }));
  },
  async edit(actorId, id, change) {
    await withTransaction(async (client) => {
      const { rows } = await client.query<ActivityRow>(
        `SELECT * FROM sponsor_activities
          WHERE id = $1 AND event_key = current_edition() AND schedule_id IS NULL FOR UPDATE`,
        [id],
      );
      const before = rows[0];
      if (!before)
        throw new NotFoundError("Activity not found", {
          id,
          code: ERROR_REASONS.SPONSOR_ACTIVITY_NOT_FOUND,
        });
      const next = translationsFrom(
        change(authoredContent({ ...before })),
        before.primary_language,
      );
      const column = (field: "title" | "description") =>
        Object.fromEntries(
          Object.entries(next).flatMap(([language, text]) =>
            text[field] ? [[language, text[field]]] : [],
          ),
        );
      const { rows: updated } = await client.query<ActivityRow>(
        `UPDATE sponsor_activities SET title_i18n = $2, description_i18n = $3
          WHERE id = $1 RETURNING *`,
        [before.id, column("title"), column("description")],
      );
      await recordActivityVersion(client, actorId, before.id, "edit");
      await audit(client, {
        actorId,
        entityType: "sponsor_activity",
        entityId: before.id,
        action: "update_translations",
        before,
        after: updated[0],
      });
    });
  },
};
