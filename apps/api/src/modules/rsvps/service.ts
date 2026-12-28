import { MEAL_ACTIVITY_KINDS } from "@hackos/shared/activity-kinds";
import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import type { Language } from "@hackos/shared/locale";
import { resolveMirroredText } from "@hackos/shared/localized-text";
import type { I18nText } from "@hackos/shared/questions";
import { type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { currentEventKey } from "../../lib/event-context.js";
import { scannableActivitySql, scannableCategoriesParam } from "../../lib/scannable.js";
import { broadcast } from "../../lib/sse.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../runtime/errors.js";
import { attendanceKind } from "../access/attendance.js";
import { roleAudienceTagsForUsers } from "../access/role-audiences.js";

/**
 * #933: meals are never offered to a registered participant, and an unclassified person is offered
 * nothing. `attending` NULL means unsure, a missing row unanswered. Rows are keyed by event_key so
 * earlier editions never leak into the current one.
 */

export type RsvpAnswer = "yes" | "no" | "unsure";

/** docs/features/catering-rsvp.md */
export interface RsvpItem {
  activityId: number;
  name: string;
  description: string | null;
  date: string;
  closesAt: string;
  location: string | null;
  answer: RsvpAnswer | null;
  locked: boolean;
  isMeal: boolean;
}

/** What staff read about somebody. */
export interface StaffRsvpItem extends RsvpItem {
  passDue: boolean;
}

export interface OfferedRsvp extends StaffRsvpItem {
  nameI18n: Record<string, string> | null;
  startsAt: string;
  endsAt: string;
  /** True for yes, no or unsure. */
  answered: boolean;
}

export const CUTOFF_HOURS_SQL = `COALESCE((SELECT meal_plan_cutoff_hours FROM editions WHERE event_key = current_edition()), 24)`;

export function mealKinds(): string[] {
  return [...MEAL_ACTIVITY_KINDS];
}

export function answerOf(attending: boolean | null, answered: boolean): RsvpAnswer | null {
  if (!answered) return null;
  if (attending === null) return "unsure";
  return attending ? "yes" : "no";
}

export function attendingOf(answer: RsvpAnswer): boolean | null {
  if (answer === "unsure") return null;
  return answer === "yes";
}

export function pickLabel(label: Record<string, string> | null | undefined, lang: string): string {
  if (!label) return "";
  const hit = [label[lang], label.en, label.es, label.gl, ...Object.values(label)].find(
    (v) => typeof v === "string" && v.trim().length > 0,
  );
  return hit ?? "";
}

const trimmedLabel = (labels: Record<string, string> | null | undefined, language: string) =>
  labels?.[language]?.trim();

function resolveName(
  override: Record<string, string> | null,
  base: { name: string; nameI18n: Record<string, string> | null; primary: string },
  lang: string,
): string {
  const own = trimmedLabel(override, lang);
  if (own) return own;
  const inherited = override && !base.nameI18n?.[lang] ? pickLabel(override, lang) : "";
  if (inherited) return inherited;
  const translated =
    lang === base.primary
      ? undefined
      : trimmedLabel(base.nameI18n, lang) || trimmedLabel(base.nameI18n, "en");
  return translated || base.name;
}

interface OfferedRow {
  user_id: number;
  activity_id: number;
  name: string;
  name_i18n: Record<string, string> | null;
  description: string | null;
  description_i18n: Record<string, string> | null;
  primary_language: string;
  starts_at: Date;
  ends_at: Date;
  location: string | null;
  location_i18n: I18nText | null;
  st_name: Record<string, string> | null;
  st_description: Record<string, string> | null;
  rsvp_date: Date | null;
  closes_at: Date;
  attending: boolean | null;
  answered: boolean;
  is_meal: boolean;
  locked: boolean;
  pass_due: boolean;
}

/** A null `kind` is offered nothing. */
export async function offeredRsvps(
  db: Queryable,
  userId: number,
  kind: string | null,
  eventKey: string,
  language: Language,
  options: { mealsOnly?: boolean } = {},
): Promise<OfferedRsvp[]> {
  const offered = await offeredRsvpsByUser(db, [{ userId, kind }], eventKey, language, options);
  return offered.get(userId) ?? [];
}

export async function offeredRsvpsByUser(
  db: Queryable,
  people: { userId: number; kind: string | null }[],
  eventKey: string,
  language: Language,
  options: { mealsOnly?: boolean } = {},
): Promise<Map<number, OfferedRsvp[]>> {
  const classified = people.filter((person) => person.kind);
  const offered = new Map<number, OfferedRsvp[]>();
  if (classified.length === 0) return offered;
  const audiences = await roleAudienceTagsForUsers(
    classified.map((person) => person.userId),
    db,
  );
  const { rows } = await db.query<OfferedRow>(
    `SELECT p.user_id, a.id AS activity_id, a.name, a.name_i18n, a.description, a.description_i18n,
            a.primary_language, s.starts_at, s.ends_at, s.location, s.location_i18n,
            st.name_i18n AS st_name, st.description_i18n AS st_description,
            st.rsvp_date,
            COALESCE(st.closes_at, s.starts_at - make_interval(hours => ${CUTOFF_HOURS_SQL})) AS closes_at,
            r.attending, (r.user_id IS NOT NULL) AS answered,
            (a.category = ANY($3::text[])) AS is_meal,
            now() >= COALESCE(st.closes_at, s.starts_at - make_interval(hours => ${CUTOFF_HOURS_SQL})) AS locked,
            (now() >= s.ends_at AND ${scannableActivitySql("a", 5)}) AS pass_due
       FROM activity_rsvp_settings st
       JOIN activities a ON a.id = st.activity_id
       JOIN schedule s ON s.id = a.schedule_id
      CROSS JOIN jsonb_to_recordset($1::jsonb) AS p(user_id int, kind text, audiences text[])
       LEFT JOIN activity_rsvps r
              ON r.activity_id = a.id AND r.user_id = p.user_id AND r.event_key = st.event_key
      WHERE st.event_key = $2 AND st.enabled
        AND s.visibility = 'shown'
        AND (p.kind = ANY(st.kinds) OR st.role_ids && ARRAY(SELECT ur.role_id FROM user_roles ur JOIN roles ro ON ro.id = ur.role_id AND ro.deleted_at IS NULL AND (ur.event_key IS NULL OR ur.event_key = current_edition()) WHERE ur.user_id = p.user_id) OR s.audiences && p.audiences)
        AND NOT (a.category = ANY($3::text[]) AND p.kind = 'participant')
        AND (NOT $4::boolean OR a.category = ANY($3::text[]))
      ORDER BY s.starts_at, a.id`,
    [
      JSON.stringify(
        classified.map(({ userId, kind }) => ({
          user_id: userId,
          kind,
          audiences: audiences.get(userId) ?? [],
        })),
      ),
      eventKey,
      mealKinds(),
      options.mealsOnly ?? false,
      scannableCategoriesParam(),
    ],
  );
  for (const row of rows) {
    const items = offered.get(row.user_id) ?? [];
    items.push(toOfferedRsvp(row, language));
    offered.set(row.user_id, items);
  }
  return offered;
}

function toOfferedRsvp(row: OfferedRow, language: Language): OfferedRsvp {
  return {
    activityId: row.activity_id,
    name: resolveName(
      row.st_name,
      { name: row.name, nameI18n: row.name_i18n, primary: row.primary_language },
      language,
    ),
    description:
      row.st_description && pickLabel(row.st_description, language)
        ? pickLabel(row.st_description, language)
        : row.description,
    date: (row.rsvp_date ?? row.starts_at).toISOString(),
    closesAt: row.closes_at.toISOString(),
    location: resolveMirroredText(row.location, row.location_i18n, language),
    answer: answerOf(row.attending, row.answered),
    locked: row.locked,
    isMeal: row.is_meal,
    passDue: row.pass_due,
    nameI18n: row.name_i18n,
    startsAt: row.starts_at.toISOString(),
    endsAt: row.ends_at.toISOString(),
    answered: row.answered,
  };
}

export function toRsvpItem(entry: OfferedRsvp): RsvpItem {
  const { passDue: _p, ...item } = toStaffRsvpItem(entry);
  return item;
}

export function toStaffRsvpItem(entry: OfferedRsvp): StaffRsvpItem {
  const { nameI18n: _n, startsAt: _s, endsAt: _e, answered: _a, ...item } = entry;
  return item;
}

async function userLanguage(db: Queryable, userId: number): Promise<Language> {
  const { rows } = await db.query<{ language: Language }>(
    `SELECT language FROM users WHERE id = $1`,
    [userId],
  );
  return rows[0]?.language ?? "en";
}

/** `readerId` is whoever reads the names. */
async function currentRsvps(
  db: Queryable,
  userId: number,
  readerId: number,
): Promise<OfferedRsvp[]> {
  const [eventKey, kind, language] = await Promise.all([
    currentEventKey(db),
    attendanceKind(db, userId),
    userLanguage(db, readerId),
  ]);
  return offeredRsvps(db, userId, kind, eventKey, language);
}

export async function getRsvps(db: Queryable, userId: number): Promise<RsvpItem[]> {
  return (await currentRsvps(db, userId, userId)).map(toRsvpItem);
}

export async function getRsvpsForStaff(
  db: Queryable,
  userId: number,
  readerId: number,
): Promise<StaffRsvpItem[]> {
  return (await currentRsvps(db, userId, readerId)).map(toStaffRsvpItem);
}

export interface RsvpAnswerInput {
  activityId: number;
  answer: RsvpAnswer;
}

export interface SubmitOptions {
  /** A staff correction is partial, audited and leaves no confirmation stamp. */
  actorId?: number;
  /** The legacy meal-plan facade requires every open meal answered. */
  mealFacade?: boolean;
}

async function lockActiveUser(client: Queryable, userId: number) {
  const { rows } = await client.query(
    `SELECT id FROM users
      WHERE id = $1 AND account_state = 'active'
      FOR UPDATE`,
    [userId],
  );
  if (!rows[0]) throw new NotFoundError("User not found", { userId });
}

// Participants are never offered food, whatever the settings say.
async function assertNoMealAnswers(client: Queryable, answers: readonly RsvpAnswerInput[]) {
  if (answers.length === 0) return;
  const { rows } = await client.query<{ id: number }>(
    `SELECT id FROM activities WHERE id = ANY($1::int[]) AND category = ANY($2::text[])`,
    [answers.map((a) => a.activityId), mealKinds()],
  );
  const meals = new Set(rows.map((row) => row.id));
  const denied = answers.find((a) => meals.has(a.activityId));
  if (denied)
    throw new ForbiddenError("Meals are not offered to participants", {
      code: "rsvp_participants_excluded",
      activityId: denied.activityId,
    });
}

interface OfferContext {
  userId: number;
  eventKey: string;
  kind: string | null;
  mealFacade: boolean;
}

/**
 * An activity switched off or hidden after the form was loaded is dropped silently; anything else
 * not offered is rejected.
 */
async function rejectUnofferedUnlessGone(
  client: Queryable,
  { userId, eventKey, kind, mealFacade }: OfferContext,
  activityId: number,
): Promise<undefined> {
  const { rows } = await client.query<{ gone: boolean }>(
    `SELECT (NOT st.enabled OR s.visibility <> 'shown') AS gone
       FROM activity_rsvp_settings st
       JOIN activities a ON a.id = st.activity_id
       JOIN schedule s ON s.id = a.schedule_id
      WHERE st.activity_id = $1 AND st.event_key = $2
        AND ($3::text = ANY(st.kinds) OR st.role_ids && ARRAY(SELECT ur.role_id FROM user_roles ur JOIN roles ro ON ro.id = ur.role_id AND ro.deleted_at IS NULL AND (ur.event_key IS NULL OR ur.event_key = current_edition()) WHERE ur.user_id = $7) OR s.audiences && $6::text[])
        AND (NOT $4::boolean OR a.category = ANY($5::text[]))`,
    [
      activityId,
      eventKey,
      kind ?? "",
      mealFacade,
      mealKinds(),
      (await roleAudienceTagsForUsers([userId], client)).get(userId) ?? [],
      userId,
    ],
  );
  if (rows[0]?.gone) return undefined;
  throw new BadRequestError("This item is not offered to you", {
    code: mealFacade ? "meal_not_offered" : "rsvp_not_offered",
    activityId,
  });
}

/** Undefined means nothing to store. */
function decideWrite(item: OfferedRsvp, input: RsvpAnswerInput, mealFacade: boolean) {
  const attending = attendingOf(input.answer);
  if (!item.locked) return { attending };
  const unchanged = item.answered && attendingOf(item.answer as RsvpAnswer) === attending;
  // The legacy facade never rejected an answer for a locked meal nobody answered.
  if (unchanged || (mealFacade && !item.answered)) return undefined;
  throw new ConflictError("Changes to this RSVP are closed", {
    code: mealFacade ? "meal_plan_locked" : "rsvp_locked",
    activityId: input.activityId,
  });
}

function assertEveryOpenMealAnswered(before: OfferedRsvp[], answers: readonly RsvpAnswerInput[]) {
  const missing = before.filter(
    (m) => !m.locked && !answers.some((a) => a.activityId === m.activityId),
  );
  if (missing.length > 0)
    throw new BadRequestError("Answer every open meal", {
      code: "meal_plan_incomplete",
      activityIds: missing.map((m) => m.activityId),
    });
}

async function collectWrites(
  client: Queryable,
  context: OfferContext,
  before: OfferedRsvp[],
  answers: readonly RsvpAnswerInput[],
) {
  const offered = new Map(before.map((m) => [m.activityId, m]));
  const writes = new Map<number, { attending: boolean | null }>();
  for (const input of answers) {
    const item = offered.get(input.activityId);
    const write = item
      ? decideWrite(item, input, context.mealFacade)
      : await rejectUnofferedUnlessGone(client, context, input.activityId);
    if (write) writes.set(input.activityId, write);
  }
  return writes;
}

async function storeRsvps(
  client: Queryable,
  userId: number,
  eventKey: string,
  writes: Map<number, { attending: boolean | null }>,
): Promise<number[]> {
  const ids = [...writes.keys()];
  if (ids.length === 0) return [];
  const { rows } = await client.query<{ activity_id: number }>(
    `INSERT INTO activity_rsvps (user_id, activity_id, event_key, attending)
     SELECT $1, t.activity_id, $2, t.attending
       FROM unnest($3::int[], $4::boolean[]) AS t(activity_id, attending)
     ON CONFLICT (user_id, activity_id, event_key)
       DO UPDATE SET attending = EXCLUDED.attending
     WHERE activity_rsvps.attending IS DISTINCT FROM EXCLUDED.attending
     RETURNING activity_id`,
    [userId, eventKey, ids, ids.map((id) => writes.get(id)?.attending ?? null)],
  );
  return rows.map((row) => row.activity_id);
}

async function auditCorrection(
  client: Queryable,
  {
    actorId,
    userId,
    mealFacade,
    before,
    changed,
    writes,
  }: {
    actorId: number;
    userId: number;
    mealFacade: boolean;
    before: OfferedRsvp[];
    changed: number[];
    writes: Map<number, { attending: boolean | null }>;
  },
) {
  const attendingAfter = before
    .filter((m) =>
      changed.includes(m.activityId)
        ? writes.get(m.activityId)?.attending === true
        : m.answer === "yes",
    )
    .map((m) => m.activityId);
  await audit(client, {
    actorId,
    entityType: "user",
    entityId: userId,
    action: mealFacade ? "meal_plan.updated" : "rsvp.updated",
    source: "admin",
    before: { attending: before.filter((m) => m.answer === "yes").map((m) => m.activityId) },
    after: { attending: attendingAfter },
  });
}

/**
 * The user row lock serializes concurrent submissions so stored answers match one whole request.
 */
export async function submitRsvps(
  userId: number,
  answers: readonly RsvpAnswerInput[],
  submitOptions: SubmitOptions = {},
): Promise<{ items: OfferedRsvp[]; changed: number[]; mealChanged: number[] }> {
  const { actorId, mealFacade = false } = submitOptions;
  const result = await withTransaction(async (client) => {
    await lockActiveUser(client, userId);
    const eventKey = await currentEventKey(client);
    const kind = await attendanceKind(client, userId);
    const language = await userLanguage(client, actorId ?? userId);
    if (kind === "participant") await assertNoMealAnswers(client, answers);

    const before = await offeredRsvps(client, userId, kind, eventKey, language, {
      mealsOnly: mealFacade,
    });
    const writes = await collectWrites(
      client,
      { userId, eventKey, kind, mealFacade },
      before,
      answers,
    );

    if (!actorId && mealFacade) assertEveryOpenMealAnswered(before, answers);
    const changed = await storeRsvps(client, userId, eventKey, writes);
    if (actorId && changed.length > 0)
      await auditCorrection(client, { actorId, userId, mealFacade, before, changed, writes });
    if (!actorId && mealFacade) {
      await client.query(
        `UPDATE users SET meal_plan_confirmed_at = COALESCE(meal_plan_confirmed_at, now())
          WHERE id = $1`,
        [userId],
      );
    }
    const items = await offeredRsvps(client, userId, kind, eventKey, language, {
      mealsOnly: mealFacade,
    });
    return {
      items,
      changed,
      mealChanged: changed.filter((id) => items.some((i) => i.activityId === id && i.isMeal)),
    };
  });
  if (result.changed.length > 0) {
    await broadcast(SSE_TOPICS.LOGISTICS, EVENTS.LOGISTICS_RSVP_UPDATED, {
      activityIds: result.changed,
    });
  }
  if (result.mealChanged.length > 0) {
    await broadcast(SSE_TOPICS.LOGISTICS, EVENTS.LOGISTICS_MEAL_PLAN_UPDATED, {
      activityIds: result.mealChanged,
    });
  }
  return result;
}
