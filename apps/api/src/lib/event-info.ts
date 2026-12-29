import type { OnboardingConfig } from "@hackos/shared/onboarding";
import type { I18nText } from "@hackos/shared/questions";
import type { PassFieldLabels, PassFieldVisibility } from "@hackos/shared/wallet-pass-labels";
import { config } from "../config.js";
import type { Queryable } from "../db/pool.js";

/** H45: one row of the view `edition_settings`. The values live in the edition's `editions` row. */
export interface EventSettings {
  event_key: string;
  is_current: boolean;
  /** Null until somebody names the event. */
  name: string | null;
  tagline: string | null;
  tagline_i18n: I18nText | null;
  timezone: string;
  event_starts_at: Date | null;
  event_ends_at: Date | null;
  hacking_starts_at: Date | null;
  hacking_ends_at: Date | null;
  show_start_countdown: boolean;
  venue_name: string | null;
  venue_latitude: number | null;
  venue_longitude: number | null;
  wifi_ssid: string | null;
  wifi_password: string | null;
  tv_language: string | null;
  pass_front_fields: { label: string; value: string }[];
  pass_back_fields: { label: string; value: string }[];
  pass_field_labels: PassFieldLabels;
  pass_field_visibility: PassFieldVisibility;
  presence_auto_entry_at: Date | null;
  presence_certainty_window_minutes: number;
  require_sponsor_shirt_size: boolean;
  require_sponsor_dietary: boolean;
  require_staff_shirt_size: boolean;
  require_staff_dietary: boolean;
  shirt_sizes: string[];
  meal_plan_cutoff_hours: number;
  helpdesk_event_access_only: boolean;
  project_drafts_open_at: Date | null;
  project_submissions_close_at: Date | null;
  helpers_start_at: Date | null;
  helpers_end_at: Date | null;
  project_draft_visibility: "team_only" | "attendees" | "public";
  project_gallery_opens_at: Date | null;
  project_gallery_audience: "staff" | "attendees" | "public";
  project_max_team_size: number | null;
  project_github_required: boolean;
  onboarding_config: OnboardingConfig;
  onboarding_revision: number;
}

const EDITION_FILTER = {
  /** The edition the installation is running, whatever the request views. */
  current: "is_current",
  /** The edition of the request (`X-Edition`), else the current one. */
  viewed: "event_key = current_edition()",
} as const;

/** H45 */
export async function readEventSettings(
  db: Queryable,
  edition: keyof typeof EDITION_FILTER,
): Promise<EventSettings> {
  const { rows } = await db.query<EventSettings>(
    `SELECT * FROM edition_settings WHERE ${EDITION_FILTER[edition]}`,
  );
  if (!rows[0]) throw new Error(`No ${edition} edition in the database`);
  return rows[0];
}

/** H45, H53: serializes settings edits and edition changes. Call it before reading what you edit. */
export async function lockEventSettings(client: Queryable): Promise<void> {
  await client.query("SELECT lock_edition_settings()");
}

export type EventSettingsPatch = Partial<Omit<EventSettings, "event_key" | "is_current">>;

/** H45: writes the current edition. The caller holds `lockEventSettings`. */
export async function saveEventSettings(
  client: Queryable,
  { name, event_starts_at, event_ends_at, ...settings }: EventSettingsPatch,
): Promise<void> {
  const columns: Record<string, unknown> = { ...settings };
  if (event_starts_at !== undefined) columns.starts_at = event_starts_at;
  if (event_ends_at !== undefined) columns.ends_at = event_ends_at;
  if (name !== undefined) {
    const label = name?.trim();
    columns.name_is_placeholder = !label;
    if (label) columns.name = label;
  }
  const names = Object.keys(columns);
  if (names.length === 0) return;
  // pg sends an array as a Postgres array, which only `shirt_sizes` is.
  const values = names.map((column) => {
    const value = columns[column];
    const isJson = typeof value === "object" && value !== null && !(value instanceof Date);
    return isJson && column !== "shirt_sizes" ? JSON.stringify(value) : value;
  });
  await client.query(
    `UPDATE editions SET ${names.map((column, i) => `${column} = $${i + 1}`).join(", ")}
      WHERE is_current`,
    values,
  );
}

/** H45: never the host's time zone. */
export async function getEventTimezone(db: Queryable): Promise<string> {
  return (await readEventSettings(db, "viewed")).timezone || "UTC";
}

/** H45/H52 */
export async function getEventName(db: Queryable): Promise<string> {
  return (await readEventSettings(db, "current")).name || config.APPLE_PASS_ORGANIZATION;
}
