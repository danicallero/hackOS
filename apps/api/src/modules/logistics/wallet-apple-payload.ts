import {
  resolvePassFieldLabels,
  resolvePassFieldVisibility,
} from "@hackos/shared/wallet-pass-labels";
import { WALLET_ACTION_LABELS } from "@hackos/shared/wallet-settings";
import { config } from "../../config.js";
import { pool } from "../../db/pool.js";
import { BadRequestError, NotFoundError } from "../../lib/errors.js";
import { userUniversityIdSql } from "../../lib/user-university.js";
import { getHighestVisibleRoleName, hasEventAccess } from "../identity/role.js";
import { PASS_TYPE_IDENTIFIER, type PassRow, resolvePassIdentity } from "./wallet-passes.js";
import {
  hexToRgb,
  readWalletSettings,
  safeWalletLink,
  venueDirections,
} from "./wallet-settings.js";

// users.language is 'en' | 'es' | 'gl' (baseline schema) — the pass header's
// month abbreviation follows the holder's language (H28).
const PASS_LOCALES: Record<string, string> = { en: "en-GB", es: "es-ES", gl: "gl-ES" };

const TEAM_IDENTIFIER = config.APPLE_TEAM_IDENTIFIER ?? "LOCALTEAM";
const ORGANIZATION_NAME = config.APPLE_PASS_ORGANIZATION;

interface PassHolder {
  name: string | null;
  surname: string | null;
  email: string | null;
  badge_id: string | null;
  language: string;
  university: string | null;
  token: string | null;
}

type PassField = { label: string; value: string };
type WalletSettings = Awaited<ReturnType<typeof readWalletSettings>>;
type ActionLabels = (typeof WALLET_ACTION_LABELS)[keyof typeof WALLET_ACTION_LABELS];

interface PassEvent {
  name: string;
  timezone: string;
  startsAt: Date | null;
  endsAt: Date | null;
  venueName: string | null;
  venueLatitude: number | null;
  venueLongitude: number | null;
  frontFields: PassField[];
  backFields: PassField[];
  labels: ReturnType<typeof resolvePassFieldLabels>;
  visible: ReturnType<typeof resolvePassFieldVisibility>;
  directionsUrl: string | null;
}

interface PassAlert {
  title: string;
  body: string;
}

interface PassContext {
  pass: PassRow;
  holder: PassHolder;
  revoked: boolean;
  event: PassEvent;
  settings: WalletSettings;
  actionLabels: ActionLabels;
  alert: PassAlert | undefined;
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
  );
}

const anchor = (url: string, label: string) =>
  `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`;

async function loadHolder(pass: PassRow): Promise<PassHolder> {
  const { rows } = await pool.query(
    `SELECT u.name, u.surname, u.email, u.badge_id, u.language, un.name AS university, t.token
       FROM users u
       -- A pass belongs to the edition it was issued in; its ticket does too.
       LEFT JOIN tickets t ON t.user_id = u.id
         AND t.event_key = (SELECT wp.event_key FROM wallet_passes wp WHERE wp.id = $2)
       LEFT JOIN universities un ON un.id = ${userUniversityIdSql("u.id")}
      WHERE u.id = $1 AND u.anonymized_at IS NULL
        AND u.account_state IN ('active', 'removal_pending')`,
    [pass.user_id, pass.id],
  );
  if (!rows[0]) throw new NotFoundError("User not found");
  return rows[0];
}

async function assertPassIssuable(pass: PassRow, holder: PassHolder): Promise<void> {
  if (pass.purpose === "ticket") {
    if (!holder.token || !(await hasEventAccess(pool, pass.user_id)))
      throw new NotFoundError("Ticket not issued");
    return;
  }
  if (pass.purpose === "badge") {
    if (!(await hasEventAccess(pool, pass.user_id))) throw new NotFoundError("Badge not issued");
    if (!holder.badge_id) throw new BadRequestError("Badge not assigned");
  }
}

async function loadEvent(settings: WalletSettings): Promise<PassEvent> {
  const { rows } = await pool.query(
    `SELECT name, tagline, timezone, event_starts_at, event_ends_at, hacking_starts_at,
            venue_name, venue_latitude, venue_longitude,
            pass_front_fields, pass_back_fields, pass_field_labels, pass_field_visibility
       FROM event_config WHERE id = 1`,
  );
  const event = rows[0] ?? {};
  const venueName: string | null = event.venue_name ?? null;
  const venueLatitude: number | null = event.venue_latitude ?? null;
  const venueLongitude: number | null = event.venue_longitude ?? null;
  return {
    name: event.name || ORGANIZATION_NAME,
    timezone: event.timezone || "UTC",
    ...eventTimes(event),
    venueName,
    venueLatitude,
    venueLongitude,
    frontFields: event.pass_front_fields ?? [],
    backFields: event.pass_back_fields ?? [],
    labels: resolvePassFieldLabels(event.pass_field_labels),
    visible: resolvePassFieldVisibility(event.pass_field_visibility),
    directionsUrl: settings.showDirections
      ? venueDirections(venueLatitude, venueLongitude, venueName, "apple")
      : null,
  };
}

// The time printed on the pass is when attendees can arrive (doors open,
// event_starts_at) — NOT hacking_starts_at, which is the countdown clock.
// Falls back to the hacking start so passes issued before event_starts_at
// is configured still carry a date. The end (multi-day aware, distinct from
// hacking_ends_at) becomes the pass's expirationDate so Wallet stops
// surfacing it afterwards.
function eventTimes(event: Record<string, string | null | undefined>) {
  const startsAtRaw = event.event_starts_at ?? event.hacking_starts_at;
  return {
    startsAt: startsAtRaw ? new Date(startsAtRaw) : null,
    endsAt: event.event_ends_at ? new Date(event.event_ends_at) : null,
  };
}

async function loadAlert(pass: PassRow, language: string): Promise<PassAlert | undefined> {
  const { rows } = await pool.query(
    `SELECT o.translations FROM wallet_operation_passes d JOIN wallet_operations o ON o.id=d.operation_id WHERE d.pass_id=$1 AND o.kind='alert' ORDER BY o.created_at DESC, o.id DESC LIMIT 1`,
    [pass.id],
  );
  return rows[0]?.translations?.[language] ?? rows[0]?.translations?.en;
}

function secondaryFields(ctx: PassContext, fullName: string, role: string) {
  if (ctx.revoked) return [];
  const { visible, labels } = ctx.event;
  return [
    ...(visible.participant ? [{ key: "name", label: labels.participant, value: fullName }] : []),
    ...(visible.role ? [{ key: "role", label: labels.role, value: role }] : []),
  ];
}

function auxiliaryFields(ctx: PassContext) {
  if (ctx.revoked) return [];
  const { visible, labels, frontFields } = ctx.event;
  const { pass, holder } = ctx;
  return [
    ...(visible.passType
      ? [
          {
            key: "purpose",
            label: labels.passType,
            value: pass.purpose === "ticket" ? labels.ticketValue : labels.badgeValue,
          },
        ]
      : []),
    ...(visible.university && holder.university
      ? [{ key: "university", label: labels.university, value: holder.university }]
      : []),
    ...(visible.email && holder.email
      ? [{ key: "email", label: labels.email, value: holder.email }]
      : []),
    // H28: admin-defined front rows follow the auto-filled holder fields.
    ...frontFields.map((field, i) => ({
      key: `front-${i}`,
      label: field.label,
      value: field.value,
    })),
  ];
}

function customBackField(field: PassField, i: number) {
  const link = safeWalletLink(field.value);
  return {
    key: `custom-${i}`,
    label: field.label,
    value: field.value,
    ...(link ? { attributedValue: anchor(link, field.label) } : {}),
  };
}

function backFields(ctx: PassContext) {
  const { event, settings, actionLabels, alert } = ctx;
  const { labels, directionsUrl } = event;
  return [
    { key: "event", label: labels.event, value: event.name },
    ...(event.venueName ? [{ key: "venue", label: labels.location, value: event.venueName }] : []),
    ...event.backFields.map((field, i) => customBackField(field, i)),
    { key: "org", label: labels.organizedBy, value: ORGANIZATION_NAME },
    ...(directionsUrl
      ? [
          {
            key: "directions",
            label: actionLabels.directions,
            value: directionsUrl,
            attributedValue: anchor(directionsUrl, actionLabels.directions),
          },
        ]
      : []),
    ...(settings.showSchedule
      ? [
          {
            key: "schedule",
            label: actionLabels.schedule,
            value: settings.scheduleUrl,
            attributedValue: anchor(settings.scheduleUrl, actionLabels.schedule),
          },
        ]
      : []),
    {
      key: "website",
      label: actionLabels.website,
      value: settings.websiteUrl,
      attributedValue: anchor(settings.websiteUrl, actionLabels.website),
    },
    {
      key: "wallet-alert",
      label: alert?.title ?? actionLabels.alert,
      value: alert ? `${alert.title}: ${alert.body}` : "",
      changeMessage: "%@",
    },
  ];
}

// Composed by hand ("20 feb, 2026") instead of toLocaleDateString: es/gl
// locale styles insert prepositions ("6 de feb. de 2026") that overflow the
// header field — only the month abbreviation itself is localized.
function headerDate(d: Date, locale: string, timeZone: string) {
  const day = d.toLocaleString(locale, { day: "numeric", timeZone });
  const month = d.toLocaleString(locale, { month: "short", timeZone }).replace(/\./g, "");
  const year = d.toLocaleString(locale, { year: "numeric", timeZone });
  return `${day} ${month}, ${year}`;
}

// Top corner of the pass, left-aligned within its field. Tickets: doors-open
// time + date ("6 feb 2026" — month abbreviated in the holder's language).
// Badges are not date-bound, so they say BADGE (the admin-customizable
// badgeValue caption, uppercased) instead of a date.
function headerFields(ctx: PassContext) {
  const { pass, revoked, holder, event } = ctx;
  if (pass.purpose === "badge")
    return [
      {
        key: "badge",
        value: event.labels.badgeValue.toUpperCase(),
        textAlignment: "PKTextAlignmentLeft",
      },
    ];
  if (!event.startsAt) return [];
  const locale = revoked ? "en-GB" : (PASS_LOCALES[holder.language] ?? "en-GB");
  return [
    {
      key: "when",
      label: event.startsAt.toLocaleTimeString(locale, {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: event.timezone,
      }),
      value: headerDate(event.startsAt, locale, event.timezone),
      textAlignment: "PKTextAlignmentLeft",
    },
  ];
}

function ticketSemantics(event: PassEvent) {
  const { venueLatitude, venueLongitude } = event;
  return {
    semantics: {
      eventType: "PKEventTypeConference",
      eventName: event.name,
      ...(event.venueName ? { venueName: event.venueName } : {}),
      ...(event.startsAt ? { eventStartDate: event.startsAt.toISOString() } : {}),
      ...(event.endsAt ? { eventEndDate: event.endsAt.toISOString() } : {}),
      ...(venueLatitude !== null && venueLongitude !== null
        ? { venueLocation: { latitude: venueLatitude, longitude: venueLongitude } }
        : {}),
    },
  };
}

function venueLocations(event: PassEvent) {
  if (event.venueLatitude === null || event.venueLongitude === null) return {};
  return {
    locations: [
      {
        latitude: event.venueLatitude,
        longitude: event.venueLongitude,
        relevantText: event.venueName ?? "Present this pass at the venue entrance.",
      },
    ],
  };
}

// H28: iOS 27 featured actions; back links remain available on older OS versions.
function featuredActions(ctx: PassContext) {
  const { directionsUrl } = ctx.event;
  return [
    ...(directionsUrl ? [{ identifier: "venue", type: "place", url: directionsUrl }] : []),
    ...(ctx.settings.showSchedule
      ? [{ identifier: "schedule", type: "viewSchedule", url: ctx.settings.scheduleUrl }]
      : []),
  ];
}

// Links the pass to the hackOS mobile app (H28): Wallet shows the app on
// the back of the pass (Open/Get button) and tapping it deep-links via
// the app scheme. appLaunchURL is ignored by PassKit unless
// associatedStoreIdentifiers is present, so both ride the same guard.
function appLink(settings: WalletSettings) {
  if (!settings.appleAppStoreId) return {};
  return {
    associatedStoreIdentifiers: [settings.appleAppStoreId],
    appLaunchURL: `${config.MOBILE_APP_SCHEME}://`,
  };
}

function barcodeFor(message: string) {
  return { message, format: "PKBarcodeFormatQR", messageEncoding: "iso-8859-1" };
}

// A pending account is allowed to fetch one already-voided pass only so
// Apple Wallet can receive its revocation update. That response must not
// be a last copy of the person's name, email, university, badge or ticket
// token. The database row is still present during the external-cleanup
// phase, so sanitize at the payload boundary as well as deleting it later.
async function resolveHolderIdentity(pass: PassRow, holder: PassHolder, revoked: boolean) {
  if (revoked) return { fullName: "Pass revoked", barcode: "REVOKED", role: "Closed" };
  const identity = resolvePassIdentity(holder, pass.user_id, pass.purpose);
  // H8 full-replacement: the pass's "role" field is simply the holder's
  // highest-visible role name — no separate badge_category bucket. A holder
  // with no visible role at all (e.g. a pure applicant) shows "Unassigned".
  const role = (await getHighestVisibleRoleName(pool, pass.user_id)) ?? "Unassigned";
  return { ...identity, role };
}

// Operator-supplied appleOptions may replace the back fields, but the
// wallet-alert row always stays last so alert pushes keep targeting it.
function mergeAppleOptions(
  payload: { eventTicket: Record<string, unknown> },
  settings: WalletSettings,
  backFieldRows: ReturnType<typeof backFields>,
) {
  const eventOptions = settings.appleOptions.eventTicket as
    | { backFields?: typeof backFieldRows }
    | undefined;
  return {
    ...payload,
    ...settings.appleOptions,
    eventTicket: {
      ...payload.eventTicket,
      ...eventOptions,
      backFields: [
        ...(eventOptions?.backFields ?? backFieldRows).filter(
          (field) => field.key !== "wallet-alert",
        ),
        backFieldRows[backFieldRows.length - 1]!,
      ],
    },
  };
}

export async function passPayload(pass: PassRow) {
  const holder = await loadHolder(pass);
  const revoked = pass.status === "voided";
  if (!revoked) await assertPassIssuable(pass, holder);

  const settings = await readWalletSettings();
  const event = await loadEvent(settings);
  const actionLabels =
    WALLET_ACTION_LABELS[holder.language as keyof typeof WALLET_ACTION_LABELS] ??
    WALLET_ACTION_LABELS.en;
  const alert = revoked ? undefined : await loadAlert(pass, holder.language);
  const ctx: PassContext = { pass, holder, revoked, event, settings, actionLabels, alert };
  const { fullName, barcode, role } = await resolveHolderIdentity(pass, holder, revoked);
  const backFieldRows = backFields(ctx);
  const header = headerFields(ctx);

  const payload = {
    formatVersion: 1,
    featuredActions: featuredActions(ctx),
    ...(pass.purpose === "ticket" ? ticketSemantics(event) : {}),
    passTypeIdentifier: PASS_TYPE_IDENTIFIER,
    teamIdentifier: TEAM_IDENTIFIER,
    organizationName: ORGANIZATION_NAME,
    description: pass.purpose === "ticket" ? "hackOS ticket" : "hackOS badge",
    serialNumber: pass.serial_number,
    authenticationToken: pass.authentication_token,
    // The device appends `v1/...` to webServiceURL itself (Apple's endpoint
    // templates are `{webServiceURL}/v1/devices/...`), so the value must NOT
    // include the version segment — with `/v1` here Wallet called
    // `/v1/v1/...`, every registration 404'd, and updates never pushed (H28).
    webServiceURL: `${config.BETTER_AUTH_URL}/api/wallet/apple`,
    sharingProhibited: true,
    voided: revoked,
    ...appLink(settings),
    ...(event.startsAt ? { relevantDate: event.startsAt.toISOString() } : {}),
    ...(event.endsAt ? { expirationDate: event.endsAt.toISOString() } : {}),
    ...venueLocations(event),
    // No primaryFields: the embedded strip image already carries "hackUDC"
    // branding text, and PassKit renders primaryFields overlaid on the strip —
    // putting the name there made it visually collide with the artwork.
    // Every auto-filled field is behind an admin show/hide toggle (H28).
    eventTicket: {
      ...(header.length > 0 ? { headerFields: header } : {}),
      secondaryFields: secondaryFields(ctx, fullName, role),
      auxiliaryFields: auxiliaryFields(ctx),
      backFields: backFieldRows,
    },
    barcode: barcodeFor(barcode),
    barcodes: [barcodeFor(barcode)],
    // #030846 is used for labels/headers and #fafafa for values such as the
    // attendee name, email, role, and pass type, as specified by the pass
    // design. #a3d5ff is the material background.
    foregroundColor: hexToRgb(settings.foregroundColor),
    backgroundColor: hexToRgb(settings.backgroundColor),
    labelColor: hexToRgb(settings.labelColor),
    suppressStripShine: true,
  };
  return mergeAppleOptions(payload, settings, backFieldRows);
}
