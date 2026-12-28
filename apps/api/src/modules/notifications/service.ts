import { CAPABILITIES } from "@hackos/shared/capabilities";
import {
  CHALLENGE_CATEGORY,
  EMAIL_OPT_IN_CATEGORIES,
  PROMOTIONAL_CATEGORY,
} from "@hackos/shared/notification-channels";
import type { Queryable } from "../../db/pool.js";
import { type AuthorizationContext, userHasAnyCapability } from "../../lib/capabilities.js";
import { BadRequestError, ForbiddenError, NotFoundError } from "../../runtime/errors.js";
import { hasEventAccess } from "../access/role.js";
import { withInboxContext } from "./inbox-context.js";
import { choosePromotionalMail } from "./promotional-consent.js";
import { type EmailPayload, normalizeLanguage, renderPushTemplate } from "./templates.js";

/**
 * `notify` only inserts outbox rows after applying H51 preferences; the dispatcher sends them (H52,
 * plan/07 §5.4).
 *
 * `queue` is the operational exception (H51): in-app and push always fire, and email cannot be
 * switched off without a push device.
 */

export type NotificationChannel = "in_app" | "email" | "push";
const ALL_CHANNELS: NotificationChannel[] = ["in_app", "email", "push"];
export const DEFAULT_CHANNELS: NotificationChannel[] = ALL_CHANNELS;

export const QUEUE_CATEGORY = "queue";
export const QUEUE_STAFF_CATEGORY = "queue.staff";
/**
 * H51: `schedule:<id>` and `schedule:type:<kind>` rows only choose which activities remind; this
 * category chooses the channels for all of them.
 */
export const REMINDER_CHANNEL_CATEGORY = "schedule";

export interface NotifyOptions {
  userId: number;
  category: string;
  channels?: NotificationChannel[];
  payload: unknown;
  /** For staff-triggered notifications. */
  actorId?: number;
  /** For system fan-out without an actor. */
  fixtureMarker?: boolean;
}

export async function hasPushDevice(db: Queryable, userId: number): Promise<boolean> {
  const { rows } = await db.query(
    `SELECT EXISTS (SELECT 1 FROM push_tokens WHERE user_id = $1) AS present`,
    [userId],
  );
  return rows[0]?.present === true;
}

function applyChannelRules(
  category: string,
  candidates: NotificationChannel[],
  overrides: Map<string, boolean>,
  hasDevice: boolean,
): NotificationChannel[] {
  if (category === PROMOTIONAL_CATEGORY) {
    return candidates.filter((channel) => channel === "email" && overrides.get("email") === true);
  }
  const emailOptIn = EMAIL_OPT_IN_CATEGORIES.includes(category);
  const noDevice = emailOptIn && !hasDevice;
  return candidates.filter((channel) => {
    if (category === QUEUE_CATEGORY && channel !== "email") return true;
    if (channel === "email" && emailOptIn) {
      // Queue notices must always reach someone: without a device, email can't be switched off.
      if (category === QUEUE_CATEGORY && noDevice) return true;
      return overrides.get("email") ?? noDevice;
    }
    return overrides.get(channel) ?? true;
  });
}

export async function resolveChannels(
  db: Queryable,
  userId: number,
  category: string,
  candidates: NotificationChannel[],
): Promise<NotificationChannel[]> {
  const { rows } = await db.query(
    `SELECT channel, enabled FROM notification_preferences WHERE user_id = $1 AND category = $2`,
    [userId, category],
  );
  const overrides = new Map<string, boolean>(
    rows.map((r: { channel: string; enabled: boolean }) => [r.channel, r.enabled]),
  );
  const needsDevice = EMAIL_OPT_IN_CATEGORIES.includes(category);
  const hasDevice = needsDevice ? await hasPushDevice(db, userId) : true;
  return applyChannelRules(category, candidates, overrides, hasDevice);
}

interface ResolveChannelsRequest {
  userId: number;
  category: string;
  candidates: NotificationChannel[];
}

/** H51 */
export async function resolveChannelsMany(
  db: Queryable,
  requests: ResolveChannelsRequest[],
): Promise<NotificationChannel[][]> {
  if (requests.length === 0) return [];
  const userIds = [...new Set(requests.map((r) => r.userId))];
  const categories = [...new Set(requests.map((r) => r.category))];
  const { rows: prefRows } = await db.query<{
    user_id: number;
    category: string;
    channel: string;
    enabled: boolean;
  }>(
    `SELECT user_id, category, channel, enabled FROM notification_preferences
      WHERE user_id = ANY($1::int[]) AND category = ANY($2::text[])`,
    [userIds, categories],
  );
  const overridesByKey = new Map<string, Map<string, boolean>>();
  for (const r of prefRows) {
    const key = `${r.user_id}\u0000${r.category}`;
    const m = overridesByKey.get(key) ?? new Map<string, boolean>();
    overridesByKey.set(key, m);
    m.set(r.channel, r.enabled);
  }
  const needsDeviceUsers = [
    ...new Set(
      requests.filter((r) => EMAIL_OPT_IN_CATEGORIES.includes(r.category)).map((r) => r.userId),
    ),
  ];
  const withDevice = new Set<number>();
  if (needsDeviceUsers.length > 0) {
    const { rows } = await db.query<{ user_id: number }>(
      `SELECT DISTINCT user_id FROM push_tokens WHERE user_id = ANY($1::int[])`,
      [needsDeviceUsers],
    );
    for (const r of rows) withDevice.add(r.user_id);
  }
  return requests.map((r) =>
    applyChannelRules(
      r.category,
      r.candidates,
      overridesByKey.get(`${r.userId}\u0000${r.category}`) ?? new Map(),
      withDevice.has(r.userId),
    ),
  );
}

function needsInboxRendering(payload: unknown): payload is EmailPayload & Record<string, unknown> {
  if (typeof payload !== "object" || payload === null) return false;
  const p = payload as EmailPayload & Record<string, unknown>;
  return typeof p.subject !== "string" && Boolean(p.template);
}

/** A template without a push text falls back to its email, whose first paragraph is "Hi Marta,". */
const GREETING = /^(?:Hi|Hola|Ola)\b[^\n]*[,:]\n+/;

/**
 * The inbox UI reads `payload.subject`/`body`, so a template-only payload is rendered up front, with
 * the short text of the push: an email's greeting and links have no place in a list (H50).
 * Explicit text is kept.
 */
function renderInboxPayload(
  payload: EmailPayload & Record<string, unknown>,
  rawLanguage: string | undefined,
): unknown {
  const { title, body } = renderPushTemplate(payload, normalizeLanguage(rawLanguage));
  return { ...payload, subject: title, body: body.replace(GREETING, "") };
}

export async function notify(db: Queryable, opts: NotifyOptions): Promise<number[]> {
  return (await notifyMany(db, [opts]))[0] as number[];
}

/**
 * `notify` for fan-outs: same checks per item in a constant number of queries. A throw leaves nothing
 * enqueued because callers run in a transaction.
 */
type NotifyUser = { id: number; is_test_account: boolean; language: string | null };

function assertNotifyTargetsScoped(items: NotifyOptions[], userById: Map<number, NotifyUser>) {
  for (const item of items) {
    const user = userById.get(item.userId);
    if (!user) throw new NotFoundError("User not found", { userId: item.userId });
    if (item.fixtureMarker !== undefined && user.is_test_account !== item.fixtureMarker) {
      throw new NotFoundError("User not found", { userId: item.userId });
    }
  }
}

async function assertNotifyActorsScoped(
  db: Queryable,
  items: NotifyOptions[],
  userById: Map<number, NotifyUser>,
): Promise<void> {
  const actorIds = [...new Set(items.flatMap((i) => (i.actorId != null ? [i.actorId] : [])))];
  if (actorIds.length === 0) return;
  const { rows: actorRows } = await db.query<{ id: number; is_test_account: boolean }>(
    `SELECT id, is_test_account FROM users WHERE id = ANY($1::int[])`,
    [actorIds],
  );
  const actorSynthetic = new Map(actorRows.map((a) => [a.id, a.is_test_account === true]));
  for (const item of items) {
    if (item.actorId == null) continue;
    const actorIsTest = actorSynthetic.get(item.actorId);
    if (actorIsTest === undefined) throw new NotFoundError("User not found");
    const subjectIsTest = (userById.get(item.userId) as NotifyUser).is_test_account;
    if (actorIsTest && !subjectIsTest) {
      throw new ForbiddenError("Review fixture operators may only act on test accounts", {
        code: "review_fixture_scope",
      });
    }
    if (!actorIsTest && subjectIsTest) throw new NotFoundError("User not found");
  }
}

function expandOutboxRows(
  items: NotifyOptions[],
  userById: Map<number, NotifyUser>,
  resolved: NotificationChannel[][],
) {
  const rowItem: number[] = [];
  const rowUser: number[] = [];
  const rowCategory: string[] = [];
  const rowChannel: string[] = [];
  const rowPayload: string[] = [];
  items.forEach((item, idx) => {
    const user = userById.get(item.userId) as NotifyUser;
    for (const channel of resolved[idx] as NotificationChannel[]) {
      const payload =
        channel === "in_app" && needsInboxRendering(item.payload)
          ? renderInboxPayload(item.payload, user.language ?? undefined)
          : item.payload;
      rowItem.push(idx);
      rowUser.push(item.userId);
      rowCategory.push(item.category);
      rowChannel.push(channel);
      rowPayload.push(JSON.stringify(payload ?? {}));
    }
  });
  return { rowItem, rowUser, rowCategory, rowChannel, rowPayload };
}

export async function notifyMany(db: Queryable, items: NotifyOptions[]): Promise<number[][]> {
  if (items.length === 0) return [];
  // H54: removal takes the same row lock, so no identity-bearing notification is enqueued after closure.
  // Locked in id order so concurrent batches cannot deadlock.
  const userIds = [...new Set(items.map((i) => i.userId))].sort((a, b) => a - b);
  const { rows: userRows } = await db.query<{
    id: number;
    is_test_account: boolean;
    language: string | null;
  }>(
    `SELECT id, is_test_account, language FROM users
      WHERE id = ANY($1::int[]) AND account_state = 'active'
      ORDER BY id
        FOR SHARE`,
    [userIds],
  );
  const userById = new Map(userRows.map((u) => [u.id, u]));
  assertNotifyTargetsScoped(items, userById);
  await assertNotifyActorsScoped(db, items, userById);

  const resolved = await resolveChannelsMany(
    db,
    items.map((i) => ({
      userId: i.userId,
      category: i.category,
      candidates: i.channels ?? DEFAULT_CHANNELS,
    })),
  );

  const { rowItem, rowUser, rowCategory, rowChannel, rowPayload } = expandOutboxRows(
    items,
    userById,
    resolved,
  );
  const ids: number[][] = items.map(() => []);
  if (rowItem.length === 0) return ids;
  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO notification_outbox (user_id, category, channel, payload)
     SELECT t.user_id, t.category, t.channel::public.notification_channel, t.payload::jsonb
       FROM unnest($1::int[], $2::text[], $3::text[], $4::text[]) WITH ORDINALITY
            AS t(user_id, category, channel, payload, ord)
      ORDER BY t.ord
     RETURNING id`,
    [rowUser, rowCategory, rowChannel, rowPayload],
  );
  // Ids are allocated in ORDER BY ord order, so ascending ids map back to rows.
  const sorted = rows.map((r) => r.id).sort((a, b) => a - b);
  sorted.forEach((id, i) => {
    (ids[rowItem[i] as number] as number[]).push(id);
  });
  return ids;
}

interface PreferenceRow {
  category: string;
  channel: NotificationChannel;
  enabled: boolean;
}

/** H51: the per-activity opt-in rows are membership markers, not channel rows, so they stay out. */
export const STATIC_CATEGORIES = [
  "announcements",
  "application",
  "project",
  CHALLENGE_CATEGORY,
  REMINDER_CHANNEL_CATEGORY,
];

export async function getPreferences(
  db: Queryable,
  userId: number,
): Promise<{
  channels: NotificationChannel[];
  mandatoryCategories: string[];
  emailOptInCategories: string[];
  hasPushDevice: boolean;
  onboardingRequired: boolean;
  overrides: PreferenceRow[];
}> {
  const { rows } = await db.query(
    `SELECT category, channel, enabled FROM notification_preferences WHERE user_id = $1 ORDER BY category, channel`,
    [userId],
  );
  const { rows: userRows } = await db.query(
    `SELECT notification_onboarded_at IS NULL AS pending FROM users WHERE id = $1`,
    [userId],
  );
  return {
    channels: ALL_CHANNELS,
    mandatoryCategories: [QUEUE_CATEGORY],
    emailOptInCategories: EMAIL_OPT_IN_CATEGORIES,
    hasPushDevice: await hasPushDevice(db, userId),
    onboardingRequired: userRows[0]?.pending === true && (await hasEventAccess(db, userId)),
    overrides: rows,
  };
}

/** Idempotent: a repeat call keeps the first timestamp. */
export async function completeNotificationOnboarding(
  db: Queryable,
  authorization: AuthorizationContext,
  userId: number,
  items: PreferenceRow[],
): Promise<void> {
  await setPreferences(db, authorization, userId, items);
  await db.query(
    `UPDATE users SET notification_onboarded_at = COALESCE(notification_onboarded_at, now())
      WHERE id = $1`,
    [userId],
  );
}

function assertPreferenceItemsAllowed(items: PreferenceRow[]): void {
  for (const item of items) {
    if (item.category === QUEUE_CATEGORY && item.channel !== "email") {
      throw new BadRequestError(
        `Category "${QUEUE_CATEGORY}" is mandatory (H51); only its email can be chosen`,
      );
    }
    if (item.category === QUEUE_STAFF_CATEGORY && item.channel !== "push") {
      throw new BadRequestError(`Category "${QUEUE_STAFF_CATEGORY}" only supports push`);
    }
    if (item.category === PROMOTIONAL_CATEGORY && item.channel !== "email") {
      throw new BadRequestError(`Category "${PROMOTIONAL_CATEGORY}" only supports email`);
    }
  }
}

// H29: staff queue alerts name teams and rooms; only queue or judging staff opt in.
async function assertStaffAlertOptIn(
  authorization: AuthorizationContext,
  items: PreferenceRow[],
): Promise<void> {
  if (!items.some((item) => item.category === QUEUE_STAFF_CATEGORY && item.enabled)) return;
  const allowed = await userHasAnyCapability(authorization, [
    CAPABILITIES.QUEUE_OPERATE,
    CAPABILITIES.QUEUE_ADMIN,
    CAPABILITIES.JUDGE_PANEL,
  ]);
  if (!allowed) {
    throw new ForbiddenError("Queue staff notifications require queue or judging access");
  }
}

export async function setPreferences(
  db: Queryable,
  authorization: AuthorizationContext,
  userId: number,
  items: PreferenceRow[],
): Promise<void> {
  const { rows: activeRows } = await db.query(
    `SELECT id FROM users
      WHERE id = $1 AND account_state = 'active'
      FOR UPDATE`,
    [userId],
  );
  if (!activeRows[0]) throw new NotFoundError("User not found", { userId });
  assertPreferenceItemsAllowed(items);
  await assertStaffAlertOptIn(authorization, items);
  if (items.length === 0) return;
  // Last write wins per (category, channel); one statement cannot upsert a key twice.
  const latest = new Map<string, PreferenceRow>();
  for (const item of items) latest.set(`${item.category}\u0000${item.channel}`, item);
  const promotional = latest.get(`${PROMOTIONAL_CATEGORY}\u0000email`);
  if (promotional) await choosePromotionalMail(db, userId, promotional.enabled);
  const rows = [...latest.values()].filter((row) => row !== promotional);
  await db.query(
    `INSERT INTO notification_preferences (user_id, category, channel, enabled)
     SELECT $1::int, t.category, t.channel::public.notification_channel, t.enabled
       FROM unnest($2::text[], $3::text[], $4::boolean[]) AS t(category, channel, enabled)
     ON CONFLICT (user_id, category, channel) DO UPDATE SET enabled = EXCLUDED.enabled`,
    [userId, rows.map((r) => r.category), rows.map((r) => r.channel), rows.map((r) => r.enabled)],
  );
}

export interface InboxItem {
  id: number;
  category: string;
  payload: unknown;
  status: string;
  sent_at: string | null;
  read_at: string | null;
  created_at: string;
}

export async function listInboxNotifications(
  db: Queryable,
  userId: number,
  opts: { unreadOnly?: boolean; limit: number; offset: number },
) {
  const unreadClause = opts.unreadOnly ? "AND read_at IS NULL" : "";
  const { rows } = await db.query<InboxItem>(
    `SELECT id, category, payload, status, sent_at, read_at, created_at
     FROM notification_outbox
     WHERE user_id = $1 AND channel = 'in_app' ${unreadClause}
     ORDER BY id DESC
     LIMIT $2 OFFSET $3`,
    [userId, opts.limit, opts.offset],
  );
  const { rows: countRows } = await db.query(
    `SELECT count(*)::int AS count FROM notification_outbox
     WHERE user_id = $1 AND channel = 'in_app' ${unreadClause}`,
    [userId],
  );
  return { items: await withInboxContext(db, rows), total: countRows[0].count as number };
}

export async function markNotificationRead(
  db: Queryable,
  userId: number,
  notificationId: number,
): Promise<{ id: number; read_at: string }> {
  const { rows } = await db.query(
    `UPDATE notification_outbox
     SET read_at = COALESCE(read_at, now())
     WHERE id = $1 AND user_id = $2 AND channel = 'in_app'
     RETURNING id, read_at`,
    [notificationId, userId],
  );
  if (!rows[0]) throw new NotFoundError("Notification not found");
  return rows[0];
}

/** H51 */
export async function markNotificationUnread(
  db: Queryable,
  userId: number,
  notificationId: number,
): Promise<{ id: number; read_at: null }> {
  const { rows } = await db.query(
    `UPDATE notification_outbox
     SET read_at = NULL
     WHERE id = $1 AND user_id = $2 AND channel = 'in_app'
     RETURNING id, read_at`,
    [notificationId, userId],
  );
  if (!rows[0]) throw new NotFoundError("Notification not found");
  return rows[0];
}

export async function deleteInboxNotification(
  db: Queryable,
  userId: number,
  notificationId: number,
): Promise<{ id: number }> {
  const { rows } = await db.query(
    `DELETE FROM notification_outbox
     WHERE id = $1 AND user_id = $2 AND channel = 'in_app'
     RETURNING id`,
    [notificationId, userId],
  );
  if (!rows[0]) throw new NotFoundError("Notification not found");
  return rows[0];
}
