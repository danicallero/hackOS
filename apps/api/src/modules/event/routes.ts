import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import { type I18nText, i18nTextSchema } from "@hackos/shared/questions";
import {
  PASS_FIELD_LABEL_KEYS,
  PASS_FIELD_VISIBILITY_KEYS,
  type PassFieldLabels,
  type PassFieldVisibility,
} from "@hackos/shared/wallet-pass-labels";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { PoolClient } from "pg";
import { z } from "zod";
import { config } from "../../config.js";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import {
  type AuthorizationContext,
  getRequestAuthorizationContext,
  requireAnyCapability,
  userHasCapability,
} from "../../lib/capabilities.js";
import { mirrorTranslations } from "../../lib/i18n-text.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import type { LocalizedContentSource } from "../../lib/localized-content.js";
import {
  type RouteAccessPolicy,
  routeAccessOption as routeAccess,
} from "../../lib/route-policy.js";
import { sharedCache } from "../../lib/shared-cache.js";
import { BadRequestError, ConflictError, ForbiddenError } from "../../runtime/errors.js";
import { propagateEventConfigChange } from "../editions/propagate.js";
import { changeCurrentEditionKey } from "../editions/service.js";
import {
  type EventReminder,
  readEventReminder,
  saveEventReminder,
} from "../reminders/event-reminders.js";

/**
 * H45/H47, H8: six independently owned settings sections share one row and resource; PUT
 * enforces one capability per field group.
 */

/** H8 */
const EVENT_SETTINGS_CAPABILITIES: Record<string, Capability> = {
  name: CAPABILITIES.EVENT_MANAGE,
  eventKey: CAPABILITIES.EVENT_MANAGE,
  projectDraftsOpenAt: CAPABILITIES.EVENT_MANAGE,
  projectSubmissionsCloseAt: CAPABILITIES.EVENT_MANAGE,
  projectDraftVisibility: CAPABILITIES.EVENT_MANAGE,
  projectGalleryOpensAt: CAPABILITIES.EVENT_MANAGE,
  projectGalleryAudience: CAPABILITIES.EVENT_MANAGE,
  projectMaxTeamSize: CAPABILITIES.EVENT_MANAGE,
  projectGithubRequired: CAPABILITIES.EVENT_MANAGE,

  eventReminderScheduledAt: CAPABILITIES.EVENT_MANAGE,
  tagline: CAPABILITIES.EVENT_MANAGE,
  taglineI18n: CAPABILITIES.EVENT_MANAGE,
  timezone: CAPABILITIES.EVENT_MANAGE,
  eventStartsAt: CAPABILITIES.EVENT_MANAGE,
  eventEndsAt: CAPABILITIES.EVENT_MANAGE,
  hackingStartsAt: CAPABILITIES.EVENT_MANAGE,
  hackingEndsAt: CAPABILITIES.EVENT_MANAGE,
  showStartCountdown: CAPABILITIES.EVENT_MANAGE,
  venueName: CAPABILITIES.VENUE_MANAGE,
  venueLatitude: CAPABILITIES.VENUE_MANAGE,
  venueLongitude: CAPABILITIES.VENUE_MANAGE,
  wifiSsid: CAPABILITIES.VENUE_MANAGE,
  wifiPassword: CAPABILITIES.VENUE_MANAGE,
  passFrontFields: CAPABILITIES.WALLET_MANAGE,
  passBackFields: CAPABILITIES.WALLET_MANAGE,
  passFieldLabels: CAPABILITIES.WALLET_MANAGE,
  passFieldVisibility: CAPABILITIES.WALLET_MANAGE,
  presenceAutoEntryAt: CAPABILITIES.PRESENCE_MANAGE,
  presenceCertaintyWindowMinutes: CAPABILITIES.PRESENCE_MANAGE,
  requireSponsorShirtSize: CAPABILITIES.INVITES_MANAGE,
  requireSponsorDietary: CAPABILITIES.INVITES_MANAGE,
  requireStaffShirtSize: CAPABILITIES.INVITES_MANAGE,
  requireStaffDietary: CAPABILITIES.INVITES_MANAGE,
  shirtSizes: CAPABILITIES.INTOLERANCES_MANAGE,
  mealPlanCutoffHours: CAPABILITIES.INTOLERANCES_MANAGE,
};

/** H11, H39 */
const FOREIGN_DATE_CAPABILITIES: Record<string, Capability> = {
  judgingStartsAt: CAPABILITIES.QUEUE_ADMIN,
  judgingEndsAt: CAPABILITIES.QUEUE_ADMIN,
  applications: CAPABILITIES.APPLICATIONS_MANAGE,
};

const EVENT_SETTINGS_ANY_CAPABILITY = [
  ...new Set(Object.values(EVENT_SETTINGS_CAPABILITIES)),
] as Capability[];

/** H8 */
export async function assertFieldCapabilities(
  context: AuthorizationContext,
  body: Record<string, unknown>,
): Promise<void> {
  const missing: { field: string; capability: Capability }[] = [];
  for (const field of Object.keys(body)) {
    const capability = EVENT_SETTINGS_CAPABILITIES[field] ?? FOREIGN_DATE_CAPABILITIES[field];
    if (!capability) continue;
    if (!(await userHasCapability(context, capability))) {
      missing.push({ field, capability });
    }
  }
  if (missing.length > 0) {
    throw new ForbiddenError(
      `Missing capability for: ${missing.map((m) => `${m.field} (${m.capability})`).join(", ")}`,
      { missing },
    );
  }
}

const backFieldSchema = z.object({
  label: z.string().min(1).max(80),
  value: z.string().min(1).max(500),
});

// H28
const frontFieldSchema = z.object({
  label: z.string().min(1).max(40),
  value: z.string().min(1).max(80),
});

const passFieldLabelsSchema = z
  .object(
    Object.fromEntries(PASS_FIELD_LABEL_KEYS.map((key) => [key, z.string().max(60).optional()])),
  )
  .strict();

const passFieldVisibilitySchema = z
  .object(
    Object.fromEntries(PASS_FIELD_VISIBILITY_KEYS.map((key) => [key, z.boolean().optional()])),
  )
  .strict();

const eventConfigBody = z
  .object({
    name: z.string().nullable().optional(),
    eventKey: z
      .string()
      .regex(/^[a-z0-9][a-z0-9-]{0,39}$/)
      .optional(),
    eventReminderScheduledAt: z.coerce.date().nullable().optional(),
    tagline: z.string().nullable().optional(),
    taglineI18n: i18nTextSchema.nullable().optional(),
    timezone: z.string().min(1).refine(isKnownTimeZone, "Unknown IANA timezone").optional(),
    eventStartsAt: z.coerce.date().nullable().optional(),
    eventEndsAt: z.coerce.date().nullable().optional(),
    hackingStartsAt: z.coerce.date().nullable().optional(),
    hackingEndsAt: z.coerce.date().nullable().optional(),
    showStartCountdown: z.boolean().optional(),
    projectDraftsOpenAt: z.coerce.date().nullable().optional(),
    projectSubmissionsCloseAt: z.coerce.date().nullable().optional(),
    projectDraftVisibility: z.enum(["team_only", "attendees", "public"]).optional(),
    projectGalleryOpensAt: z.coerce.date().nullable().optional(),
    projectGalleryAudience: z.enum(["staff", "attendees", "public"]).optional(),
    projectMaxTeamSize: z.number().int().positive().max(100).nullable().optional(),
    projectGithubRequired: z.boolean().optional(),

    presenceAutoEntryAt: z.coerce.date().nullable().optional(),
    presenceCertaintyWindowMinutes: z.number().int().min(15).max(10080).optional(),
    venueName: z.string().nullable().optional(),
    venueLatitude: z.number().min(-90).max(90).nullable().optional(),
    venueLongitude: z.number().min(-180).max(180).nullable().optional(),
    // H42: venue screens only, never the public feed.
    wifiSsid: z.string().max(64).nullable().optional(),
    wifiPassword: z.string().max(128).nullable().optional(),
    passFrontFields: z.array(frontFieldSchema).max(4).optional(),
    passBackFields: z.array(backFieldSchema).max(20).optional(),
    passFieldLabels: passFieldLabelsSchema.optional(),
    passFieldVisibility: passFieldVisibilitySchema.optional(),
    // H10
    requireSponsorShirtSize: z.boolean().optional(),
    requireSponsorDietary: z.boolean().optional(),
    requireStaffShirtSize: z.boolean().optional(),
    requireStaffDietary: z.boolean().optional(),
    // #933
    mealPlanCutoffHours: z.number().int().min(0).max(168).optional(),
    // H12
    shirtSizes: z
      .array(z.string().trim().min(1).max(10))
      .min(1)
      .max(20)
      .refine((sizes) => new Set(sizes).size === sizes.length, {
        message: "shirt sizes must be unique",
      })
      .optional(),
  })
  .strict();

const DEFAULTS = {
  event_key: "default",
  name: null,
  tagline: null,
  tagline_i18n: null,
  timezone: "Europe/Madrid",
  event_starts_at: null,
  event_ends_at: null,
  hacking_starts_at: null,
  hacking_ends_at: null,
  show_start_countdown: false,
  presence_auto_entry_at: null,
  presence_certainty_window_minutes: 720,
  venue_name: null,
  venue_latitude: null,
  venue_longitude: null,
  wifi_ssid: null,
  wifi_password: null,
  pass_front_fields: [],
  pass_back_fields: [],
  pass_field_labels: {},
  pass_field_visibility: {},
  require_sponsor_shirt_size: false,
  require_sponsor_dietary: false,
  require_staff_shirt_size: false,
  require_staff_dietary: false,
  shirt_sizes: ["XS", "S", "M", "L", "XL", "XXL"],
  meal_plan_cutoff_hours: 24,
  project_drafts_open_at: null,
  project_submissions_close_at: null,
  project_draft_visibility: "team_only",
  project_gallery_opens_at: null,
  project_gallery_audience: "staff",
  project_max_team_size: null,
  project_github_required: false,
} as const;

export interface EventConfigRow {
  event_key: string;
  project_drafts_open_at: string | null;
  project_submissions_close_at: string | null;
  project_draft_visibility: string;
  project_gallery_opens_at: string | null;
  project_gallery_audience: string;
  project_max_team_size: number | null;
  project_github_required: boolean;

  name: string | null;
  tagline: string | null;
  tagline_i18n: I18nText | null;
  timezone: string;
  event_starts_at: string | null;
  event_ends_at: string | null;
  hacking_starts_at: string | null;
  hacking_ends_at: string | null;
  show_start_countdown: boolean;
  presence_auto_entry_at: string | null;
  presence_certainty_window_minutes: number;
  venue_name: string | null;
  venue_latitude: number | null;
  venue_longitude: number | null;
  wifi_ssid: string | null;
  wifi_password: string | null;
  pass_front_fields: { label: string; value: string }[];
  pass_back_fields: { label: string; value: string }[];
  pass_field_labels: PassFieldLabels;
  pass_field_visibility: PassFieldVisibility;
  require_sponsor_shirt_size: boolean;
  require_sponsor_dietary: boolean;
  require_staff_shirt_size: boolean;
  require_staff_dietary: boolean;
  shirt_sizes: string[];
  meal_plan_cutoff_hours: number;
}

export type EventConfigBody = z.infer<typeof eventConfigBody>;

const CLEARABLE_FIELDS: ReadonlyArray<[keyof EventConfigRow, keyof EventConfigBody]> = [
  ["name", "name"],
  ["tagline", "tagline"],
  ["event_starts_at", "eventStartsAt"],
  ["event_ends_at", "eventEndsAt"],
  ["hacking_starts_at", "hackingStartsAt"],
  ["hacking_ends_at", "hackingEndsAt"],
  ["show_start_countdown", "showStartCountdown"],
  ["presence_auto_entry_at", "presenceAutoEntryAt"],
  ["venue_name", "venueName"],
  ["venue_latitude", "venueLatitude"],
  ["venue_longitude", "venueLongitude"],
  ["wifi_ssid", "wifiSsid"],
  ["wifi_password", "wifiPassword"],
  ["pass_back_fields", "passBackFields"],
  ["pass_field_labels", "passFieldLabels"],
  ["pass_field_visibility", "passFieldVisibility"],
  ["require_sponsor_shirt_size", "requireSponsorShirtSize"],
  ["require_sponsor_dietary", "requireSponsorDietary"],
  ["require_staff_shirt_size", "requireStaffShirtSize"],
  ["require_staff_dietary", "requireStaffDietary"],
  ["shirt_sizes", "shirtSizes"],
];

// Required columns: null keeps the stored value.
const REQUIRED_FIELDS: ReadonlyArray<[keyof EventConfigRow, keyof EventConfigBody]> = [
  ["event_key", "eventKey"],
  ["timezone", "timezone"],
  ["presence_certainty_window_minutes", "presenceCertaintyWindowMinutes"],
  ["meal_plan_cutoff_hours", "mealPlanCutoffHours"],
];

function applyConfigPatch(base: EventConfigRow, b: EventConfigBody): EventConfigRow {
  const next: Record<string, unknown> = { ...base };
  for (const [column, key] of CLEARABLE_FIELDS) if (b[key] !== undefined) next[column] = b[key];
  for (const [column, key] of REQUIRED_FIELDS) next[column] = b[key] ?? base[column];
  return next as unknown as EventConfigRow;
}

function assertEndAfterStart(start: string | null, end: string | null, window: string) {
  if (start !== null && end !== null && new Date(end).getTime() <= new Date(start).getTime())
    throw new BadRequestError(`${window}EndsAt must be after ${window}StartsAt`);
}

function assertVenueCoordinatesPaired(next: EventConfigRow) {
  if ((next.venue_latitude === null) !== (next.venue_longitude === null))
    throw new BadRequestError("venueLatitude and venueLongitude must be set together");
}

// H12: sizes are plain text on users, so removing one in use would orphan values.
async function assertShirtSizesRemovable(client: Queryable, before: string[], after: string[]) {
  const removedSizes = before.filter((s) => !after.includes(s));
  if (removedSizes.length === 0) return;
  const { rows: inUse } = await client.query<{ shirt_size: string; n: number }>(
    `SELECT shirt_size, count(*)::int AS n FROM users
      WHERE shirt_size = ANY($1::text[]) GROUP BY shirt_size ORDER BY shirt_size`,
    [removedSizes],
  );
  if (inUse.length > 0) {
    throw new ConflictError(
      `Shirt sizes in use can't be removed: ${inUse.map((r) => `${r.shirt_size} (${r.n})`).join(", ")}`,
      { shirtSizesInUse: inUse.map((r) => ({ value: r.shirt_size, count: r.n })) },
    );
  }
}

// Columns are literals, never request input.
const EXTRA_SETTINGS: ReadonlyArray<[keyof EventConfigBody, string, string]> = [
  ["taglineI18n", "tagline_i18n", "$1::jsonb"],
  ["projectDraftsOpenAt", "project_drafts_open_at", "$1"],
  ["projectSubmissionsCloseAt", "project_submissions_close_at", "$1"],
  ["projectDraftVisibility", "project_draft_visibility", "$1"],
  ["projectGalleryOpensAt", "project_gallery_opens_at", "$1"],
  ["projectGalleryAudience", "project_gallery_audience", "$1"],
  ["projectMaxTeamSize", "project_max_team_size", "$1"],
  ["passFrontFields", "pass_front_fields", "$1::jsonb"],
  ["projectGithubRequired", "project_github_required", "$1"],
];

async function applyExtraSettings(client: Queryable, b: EventConfigBody) {
  for (const [key, column, placeholder] of EXTRA_SETTINGS) {
    const value = b[key];
    if (value === undefined) continue;
    await client.query(`UPDATE event_config SET ${column}=${placeholder} WHERE id=1`, [
      key === "passFrontFields" ? JSON.stringify(value) : value,
    ]);
  }
}

export async function readConfig(db: Queryable = pool): Promise<EventConfigRow> {
  const { rows } = await db.query(
    `SELECT event_key, name, tagline, tagline_i18n, timezone, event_starts_at, event_ends_at,
            hacking_starts_at, hacking_ends_at,
            show_start_countdown,
            presence_auto_entry_at, presence_certainty_window_minutes,
            venue_name, venue_latitude, venue_longitude,
            wifi_ssid, wifi_password,
            pass_front_fields, pass_back_fields, pass_field_labels, pass_field_visibility,
            require_sponsor_shirt_size, require_sponsor_dietary,
            require_staff_shirt_size, require_staff_dietary, shirt_sizes,
            meal_plan_cutoff_hours, project_drafts_open_at,project_submissions_close_at,project_draft_visibility,project_gallery_opens_at,project_gallery_audience,project_max_team_size,project_github_required
       FROM event_config WHERE id = 1`,
  );
  return rows[0] ?? DEFAULTS;
}

/** H39: owned by the queue module. */
export async function readJudgingWindow(db: Queryable = pool): Promise<{
  judging_starts_at: string | null;
  judging_ends_at: string | null;
}> {
  const { rows } = await db.query(
    `SELECT schedule_start_at, schedule_end_at FROM queue_settings WHERE id = 1`,
  );
  return {
    judging_starts_at: rows[0]?.schedule_start_at ?? null,
    judging_ends_at: rows[0]?.schedule_end_at ?? null,
  };
}

function toPublic(
  row: EventConfigRow,
  judging: { judging_starts_at: string | null; judging_ends_at: string | null },
) {
  return {
    eventKey: row.event_key,
    name: row.name,
    tagline: row.tagline,
    taglineI18n: row.tagline_i18n,
    timezone: row.timezone,
    eventStartsAt: row.event_starts_at,
    eventEndsAt: row.event_ends_at,
    hackingStartsAt: row.hacking_starts_at,
    hackingEndsAt: row.hacking_ends_at,
    showStartCountdown: row.show_start_countdown,
    // H19
    projectDraftsOpenAt: row.project_drafts_open_at,
    projectSubmissionsCloseAt: row.project_submissions_close_at,
    projectDraftVisibility: row.project_draft_visibility,
    projectGalleryOpensAt: row.project_gallery_opens_at,
    projectGalleryAudience: row.project_gallery_audience,
    projectMaxTeamSize: row.project_max_team_size,
    projectGithubRequired: row.project_github_required,

    presenceAutoEntryAt: row.presence_auto_entry_at,
    presenceCertaintyWindowMinutes: row.presence_certainty_window_minutes,
    judgingStartsAt: judging.judging_starts_at,
    judgingEndsAt: judging.judging_ends_at,
    venueName: row.venue_name,
    venueLatitude: row.venue_latitude,
    venueLongitude: row.venue_longitude,
    passFrontFields: row.pass_front_fields,
    passBackFields: row.pass_back_fields,
    passFieldLabels: row.pass_field_labels,
    passFieldVisibility: row.pass_field_visibility,
    // Read-only deploy-time value, so the settings page can show it.
    organizerName: config.APPLE_PASS_ORGANIZATION,
    // H12
    shirtSizes: row.shirt_sizes,
  };
}

/** H42: Wi-Fi credentials are deliberately absent from /api/public/event. */
function toAdmin(
  row: EventConfigRow,
  judging: { judging_starts_at: string | null; judging_ends_at: string | null },
  eventReminder: EventReminder | null = null,
) {
  return {
    ...toPublic(row, judging),
    eventReminder,
    wifiSsid: row.wifi_ssid,
    wifiPassword: row.wifi_password,
    requireSponsorShirtSize: row.require_sponsor_shirt_size,
    requireSponsorDietary: row.require_sponsor_dietary,
    requireStaffShirtSize: row.require_staff_shirt_size,
    requireStaffDietary: row.require_staff_dietary,
    mealPlanCutoffHours: row.meal_plan_cutoff_hours,
  };
}

function isKnownTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** H45, H52 */
export async function lockEventConfig(client: Queryable): Promise<void> {
  await client.query("SELECT pg_advisory_xact_lock(603, 1)");
}

/** H49: a different plain `tagline` replaces the translations, which would otherwise hide it. */
function withTaglineMirror(input: EventConfigBody, current: EventConfigRow): EventConfigBody {
  if (input.taglineI18n) {
    const { text, translations } = mirrorTranslations(input.taglineI18n);
    return { ...input, tagline: text, taglineI18n: translations };
  }
  if (input.taglineI18n === null) return { ...input, tagline: input.tagline ?? null };
  if (input.tagline !== undefined && input.tagline !== current.tagline)
    return { ...input, taglineI18n: null };
  return input;
}

/** H45, H53 */
export async function saveEventConfig(
  client: PoolClient,
  actorId: number | null,
  input: EventConfigBody,
) {
  // H45/H52: serialize edits, including first-save scheduling.
  await lockEventConfig(client);
  const current = await readConfig(client);
  const reminderBefore = await readEventReminder(client);
  // A key change activates the target edition first: activation replaces the live row, so edits
  // must apply onto the target. `current` stays the pre-change state for audit and wallet diff.
  if (input.eventKey !== undefined && input.eventKey !== current.event_key) {
    if (current.event_key !== "default" && input.eventKey === "default") {
      throw new BadRequestError("The legacy default event key cannot be reused");
    }
    // The first rename adopts the legacy default edition; later keys open another and keep the
    // previous one (docs/multi-edition-plan.md).
    await changeCurrentEditionKey(client, actorId, current.event_key, input.eventKey);
  }
  const base =
    input.eventKey !== undefined && input.eventKey !== current.event_key
      ? await readConfig(client)
      : current;
  const b = withTaglineMirror(input, base);
  const next = applyConfigPatch(base, b);
  assertEndAfterStart(next.hacking_starts_at, next.hacking_ends_at, "hacking");
  await assertShirtSizesRemovable(client, base.shirt_sizes, next.shirt_sizes);
  assertEndAfterStart(next.event_starts_at, next.event_ends_at, "event");
  assertVenueCoordinatesPaired(next);
  const { rows } = await client.query(
    `INSERT INTO event_config
      (id, name, tagline, timezone, event_starts_at, event_ends_at,
       hacking_starts_at, hacking_ends_at,
       show_start_countdown,
       presence_auto_entry_at, presence_certainty_window_minutes,
       venue_name, venue_latitude, venue_longitude,
       wifi_ssid, wifi_password,
       pass_back_fields, pass_field_labels, pass_field_visibility,
       require_sponsor_shirt_size, require_sponsor_dietary,
       require_staff_shirt_size, require_staff_dietary, shirt_sizes,
       meal_plan_cutoff_hours, event_key)
   VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16::jsonb, $17::jsonb, $18::jsonb, $19, $20, $21, $22, $23, $24, $25)
   ON CONFLICT (id) DO UPDATE
      SET name = EXCLUDED.name, tagline = EXCLUDED.tagline, timezone = EXCLUDED.timezone,
          event_starts_at = EXCLUDED.event_starts_at,
          event_ends_at = EXCLUDED.event_ends_at,
          hacking_starts_at = EXCLUDED.hacking_starts_at,
          hacking_ends_at = EXCLUDED.hacking_ends_at,
          show_start_countdown = EXCLUDED.show_start_countdown,
          presence_auto_entry_at = EXCLUDED.presence_auto_entry_at,
          presence_certainty_window_minutes = EXCLUDED.presence_certainty_window_minutes,
          venue_name = EXCLUDED.venue_name,
          venue_latitude = EXCLUDED.venue_latitude,
          venue_longitude = EXCLUDED.venue_longitude,
          wifi_ssid = EXCLUDED.wifi_ssid,
          wifi_password = EXCLUDED.wifi_password,
          pass_back_fields = EXCLUDED.pass_back_fields,
          pass_field_labels = EXCLUDED.pass_field_labels,
          pass_field_visibility = EXCLUDED.pass_field_visibility,
          require_sponsor_shirt_size = EXCLUDED.require_sponsor_shirt_size,
          require_sponsor_dietary = EXCLUDED.require_sponsor_dietary,
          require_staff_shirt_size = EXCLUDED.require_staff_shirt_size,
          require_staff_dietary = EXCLUDED.require_staff_dietary,
          shirt_sizes = EXCLUDED.shirt_sizes,
          meal_plan_cutoff_hours = EXCLUDED.meal_plan_cutoff_hours
   RETURNING name, tagline, timezone, event_starts_at, event_ends_at,
             hacking_starts_at, hacking_ends_at,
             show_start_countdown,
             presence_auto_entry_at, presence_certainty_window_minutes,
             venue_name, venue_latitude, venue_longitude,
             wifi_ssid, wifi_password,
             pass_back_fields, pass_field_labels, pass_field_visibility,
             require_sponsor_shirt_size, require_sponsor_dietary,
             require_staff_shirt_size, require_staff_dietary, shirt_sizes,
             meal_plan_cutoff_hours`,
    [
      next.name,
      next.tagline,
      next.timezone,
      next.event_starts_at,
      next.event_ends_at,
      next.hacking_starts_at,
      next.hacking_ends_at,
      next.show_start_countdown,
      next.presence_auto_entry_at,
      next.presence_certainty_window_minutes,
      next.venue_name,
      next.venue_latitude,
      next.venue_longitude,
      next.wifi_ssid,
      next.wifi_password,
      JSON.stringify(next.pass_back_fields),
      JSON.stringify(next.pass_field_labels),
      JSON.stringify(next.pass_field_visibility),
      next.require_sponsor_shirt_size,
      next.require_sponsor_dietary,
      next.require_staff_shirt_size,
      next.require_staff_dietary,
      next.shirt_sizes,
      next.meal_plan_cutoff_hours,
      // The column default is the request-scoped edition, which was just left behind.
      next.event_key,
    ],
  );
  await applyExtraSettings(client, b);
  const phaseCheck = await client.query(
    `SELECT COALESCE(project_submissions_close_at,hacking_ends_at) < COALESCE(project_drafts_open_at,hacking_starts_at) AS invalid FROM event_config WHERE id=1`,
  );
  if (phaseCheck.rows[0]?.invalid)
    throw new BadRequestError("Project submission close must follow draft opening");
  rows[0] = await readConfig(client);
  if (b.eventReminderScheduledAt !== undefined)
    await saveEventReminder(client, actorId, b.eventReminderScheduledAt);
  const reminder = await readEventReminder(client);
  const judging = await readJudgingWindow(client);
  await audit(client, {
    actorId: actorId,
    entityType: "event_config",
    entityId: 1,
    action: "updated",
    changedFields: Object.keys(b),
    before: toAdmin(current, judging, reminderBefore),
    // The Wi-Fi password is a credential: audit only that it changed.
    after: {
      ...toAdmin(rows[0], judging, reminder),
      wifiPassword: rows[0].wifi_password ? "***" : null,
    },
  });

  return { current, row: rows[0], judging, reminder };
}

export const eventTexts: LocalizedContentSource = {
  type: "event",
  currentEditionOnly: true,
  async list(db) {
    const { name, tagline_i18n } = await readConfig(db);
    return tagline_i18n ? [{ id: "1", label: name ?? "", content: { tagline: tagline_i18n } }] : [];
  },
  async edit(actorId, _id, change) {
    const saved = await withTransaction(async (client) => {
      await lockEventConfig(client);
      const { tagline_i18n } = await readConfig(client);
      const next = change({ tagline: tagline_i18n });
      return saveEventConfig(client, actorId, { taglineI18n: i18nTextSchema.parse(next.tagline) });
    });
    await propagateEventConfigChange(saved.current, saved.row);
  },
};

export function registerEventRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const publicContent = {
    kind: "public",
    anonymousCategory: "public-content",
  } as const satisfies RouteAccessPolicy;
  // Reads are open to any section manager; writes are enforced per field (H8).
  const eventSettingsRead = {
    kind: "capability",
    anyOf: EVENT_SETTINGS_ANY_CAPABILITY,
  } as const satisfies RouteAccessPolicy;

  r.get(
    "/api/public/event",
    {
      ...routeAccess(publicContent),
      schema: {
        summary: "Public event countdown feed",
        description:
          "Anonymous event identity (`tagline` is the fallback text, `taglineI18n` the es/gl/en one), public countdown windows and venue projection for website and TV consumers. It never includes venue Wi-Fi credentials.",
      },
    },
    () =>
      sharedCache("content", "event-public", 15, async () =>
        toPublic(await readConfig(), await readJudgingWindow()),
      ),
  );

  r.get(
    "/api/event",
    {
      ...routeAccess(eventSettingsRead),
      preHandler: requireAnyCapability(...EVENT_SETTINGS_ANY_CAPABILITY),
      schema: {
        summary:
          "Read the full event config, including venue, Wi-Fi credentials and Wallet pass back fields.",
        description:
          "Staff-only counterpart of GET /api/public/event, readable by anyone holding at least one event-settings capability (EVENT_MANAGE, VENUE_MANAGE, WALLET_MANAGE, PRESENCE_MANAGE, INVITES_MANAGE, INTOLERANCES_MANAGE). Includes the latest pre-event email reminder status. Adds the venue Wi-Fi credentials on top of everything the public feed returns, for the settings page.",
      },
    },
    async () =>
      toAdmin(await readConfig(), await readJudgingWindow(), await readEventReminder(pool)),
  );

  r.put(
    "/api/event",
    {
      // Singleton settings of the current edition (multi-edition plan).
      ...routeAccess({ ...eventSettingsRead, edition: "current" }),
      preHandler: [requireAnyCapability(...EVENT_SETTINGS_ANY_CAPABILITY), idempotencyGuard],
      schema: {
        summary: "Update event config",
        description:
          "Atomically saves the edition eventKey (first rename adopts legacy evidence; later changes preserve history) and an optional eventReminderScheduledAt (null cancels a pending pre-event email) alongside the event settings. The reminder requires event:manage and a future send before doors open. Updates name/tagline/timezone (`taglineI18n` holds the es/gl/en tagline and `tagline` mirrors its first non-empty text; a different `tagline` sent alone replaces the translations), event start (doors open — the time shown on the Wallet pass), hacking window, venue (name + GPS), the Wallet pass custom front fields (`passFrontFields`, up to 4 short label/value rows shown after the holder fields) and back-field list, field-label overrides, per-field show/hide toggles, whether participants may create their own project (H19), presence-detection policy, whether invited sponsors/staff must supply a shirt size and/or see dietary-restriction fields when claiming their account (H10), the shirt-size options offered by every picker in the app (H12), and `mealPlanCutoffHours` (0–168, #933): how many hours before each meal sponsor meal plans lock. Fields omitted from the body are left unchanged. Each field is additionally gated by its own owning capability (EVENT_MANAGE for identity/timing, VENUE_MANAGE, WALLET_MANAGE, PRESENCE_MANAGE, INVITES_MANAGE for the sponsor/staff requirements, INTOLERANCES_MANAGE for shirtSizes and mealPlanCutoffHours) — a 403 names exactly which field(s) the caller lacks rights to. When the saved config actually changes, Apple Wallet devices are pushed and the shared Google Wallet event-ticket class is refreshed for saved tickets. A change to the event start, the hacking window or the timezone also runs the Live Activity worker early, so running deadline and accreditation Live Activities follow it within seconds.",
        body: eventConfigBody,
      },
    },
    async (req) => {
      const b = req.body;
      await assertFieldCapabilities(getRequestAuthorizationContext(req), b);
      const { current, row, judging, reminder } = await withTransaction((client) =>
        saveEventConfig(client, req.userId, b),
      );

      await propagateEventConfigChange(current, row);

      return toAdmin(row, judging, reminder);
    },
  );
}
