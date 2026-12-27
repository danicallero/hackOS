import { createHash, createSign, randomBytes } from "node:crypto";
import {
  resolvePassFieldLabels,
  resolvePassFieldVisibility,
} from "@hackos/shared/wallet-pass-labels";
import {
  WALLET_ACTION_LABELS,
  type WalletAlert,
  type WalletSettings,
} from "@hackos/shared/wallet-settings";
import { config } from "../../config.js";
import { pool } from "../../db/pool.js";
import type { EventSettings } from "../../lib/event-info.js";
import { userUniversityIdSql } from "../../lib/user-university.js";
import { NotFoundError, ServiceUnavailableError } from "../../runtime/errors.js";
import { getHighestVisibleRoleName } from "../access/role.js";
import {
  ensureGooglePassRecord,
  type GoogleObjectType,
  type Purpose,
  resolvePassIdentity,
} from "./wallet-passes.js";
import { readWalletSettings, safeWalletLink, venueDirections } from "./wallet-settings.js";
import { enqueueWalletSync } from "./wallet-sync-queue.js";

/** H28: ticket classes are reviewed separately, so the Save JWT embeds only the object. */

const WALLET_API_BASE = "https://walletobjects.googleapis.com/walletobjects/v1";
const OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const OAUTH_SCOPE = "https://www.googleapis.com/auth/wallet_object.issuer";
const ORGANIZATION_NAME = config.APPLE_PASS_ORGANIZATION;

function requireConfigured(): void {
  if (!config.googleWalletConfigured) {
    throw new ServiceUnavailableError(
      "Google Wallet is not configured (GOOGLE_WALLET_ISSUER_ID / GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL / GOOGLE_WALLET_PRIVATE_KEY_PEM)",
    );
  }
}

function decodePrivateKey(): string {
  return Buffer.from(config.GOOGLE_WALLET_PRIVATE_KEY_PEM!, "base64").toString("utf8");
}

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

function signJwt(claims: Record<string, unknown>): string {
  const header = { alg: "RS256", typ: "JWT" };
  const signingInput = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(claims))}`;
  const signature = createSign("RSA-SHA256").update(signingInput).sign(decodePrivateKey());
  return `${signingInput}.${base64url(signature)}`;
}

function classId(purpose: Purpose, event: GoogleEventConfig): string {
  const suffix = config.NODE_ENV === "production" ? "" : "_staging";
  const editionSuffix = event.google_class_per_edition ? `_${event.event_key}` : "";
  return `${config.GOOGLE_WALLET_ISSUER_ID}.hackos_${purpose}${suffix}${editionSuffix}`;
}

function eventTicketClassId(event: GoogleEventConfig): string {
  const suffix = config.NODE_ENV === "production" ? "" : "_staging";
  const base =
    config.GOOGLE_WALLET_EVENT_TICKET_CLASS_ID ??
    `${config.GOOGLE_WALLET_ISSUER_ID}.hackos_event_ticket${suffix}`;
  return event.google_class_per_edition ? `${base}_${event.event_key}` : base;
}

function localized(value: string) {
  return { defaultValue: { language: "en-US", value } };
}

function walletImage(uri: string | undefined, description: string) {
  const value = uri?.trim();
  return value ? { sourceUri: { uri: value, description } } : undefined;
}

function templateItem(fieldPath: string) {
  return { firstValue: { fields: [{ fieldPath }] } };
}

function customTextModules(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is Record<string, unknown> =>
          !!item && typeof item === "object" && !Array.isArray(item),
      )
    : [];
}
function mergeTextModules<T extends { id: string }>(
  base: T[],
  extra: unknown,
): Record<string, unknown>[] {
  const modules: Record<string, unknown>[] = [...base];
  for (const item of customTextModules(extra)) {
    const index = modules.findIndex((module) => module.id === item.id);
    if (index >= 0) modules[index] = { ...modules[index], ...item };
    else modules.push(item);
  }
  return modules;
}

function genericClass(purpose: Purpose, event: GoogleEventConfig) {
  return { id: classId(purpose, event) };
}

type GoogleEventConfig = Pick<
  EventSettings,
  | "event_key"
  | "name"
  | "pass_front_fields"
  | "pass_back_fields"
  | "pass_field_labels"
  | "pass_field_visibility"
  | "venue_name"
  | "venue_latitude"
  | "venue_longitude"
  | "event_starts_at"
  | "event_ends_at"
  | "hacking_starts_at"
  | "hacking_ends_at"
> & { google_class_per_edition: boolean; settings: WalletSettings };

async function readEventConfig(eventKey?: string): Promise<GoogleEventConfig> {
  const { rows } = eventKey
    ? await pool.query<EventSettings & { google_class_per_edition: boolean }>(
        `SELECT s.*, e.google_class_per_edition
           FROM edition_settings s
           JOIN editions e ON e.event_key = s.event_key
          WHERE s.event_key = $1`,
        [eventKey],
      )
    : await pool.query<EventSettings & { google_class_per_edition: boolean }>(
        `SELECT s.*, e.google_class_per_edition
           FROM edition_settings s
           JOIN editions e ON e.event_key = s.event_key
          WHERE s.event_key = current_edition()`,
      );
  const event = rows[0];
  if (!event) throw new NotFoundError("Edition not found", { edition: eventKey ?? "current" });
  return {
    ...event,
    settings: await readWalletSettings(pool, event.event_key),
  };
}

function isoDate(value: string | Date | null): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function eventWindow(event: GoogleEventConfig) {
  const start = isoDate(event.event_starts_at ?? event.hacking_starts_at);
  const end = isoDate(event.event_ends_at ?? event.hacking_ends_at);
  const ordered = start !== null && end !== null && Date.parse(end) > Date.parse(start);
  return { start, end, ordered };
}

function eventDateTime(event: GoogleEventConfig) {
  const doorsOpen = isoDate(event.event_starts_at);
  const { start, end, ordered } = eventWindow(event);
  return {
    ...(doorsOpen ? { doorsOpen } : {}),
    ...(start ? { start } : {}),
    ...(ordered ? { end } : {}),
  };
}

function validTimeInterval(event: GoogleEventConfig) {
  const { start, end, ordered } = eventWindow(event);
  if (!ordered) return {};
  return { validTimeInterval: { start: { date: start }, end: { date: end } } };
}

function hasVenueCoordinates(event: GoogleEventConfig) {
  return (
    event.venue_latitude !== null &&
    event.venue_longitude !== null &&
    Number.isFinite(event.venue_latitude) &&
    Number.isFinite(event.venue_longitude)
  );
}

function configuredIssuerName(options: { issuerName?: unknown }): string {
  return typeof options.issuerName === "string" ? options.issuerName : ORGANIZATION_NAME;
}

function cardRows(paths: string[]) {
  const rows = [];
  for (let i = 0; i < paths.length; i += 2)
    rows.push(
      paths[i + 1]
        ? { twoItems: { startItem: templateItem(paths[i]!), endItem: templateItem(paths[i + 1]!) } }
        : { oneItem: { item: templateItem(paths[i]!) } },
    );
  // Google rejects a card template with more than three rows.
  return rows.slice(0, 3);
}

function detailsItems(
  event: GoogleEventConfig,
  dateTime: ReturnType<typeof eventDateTime>,
  venueName: string | undefined,
  paths: string[],
) {
  return [
    ...(dateTime.start ? [{ item: templateItem("class.dateTime.start") }] : []),
    ...(dateTime.end ? [{ item: templateItem("class.dateTime.end") }] : []),
    ...(venueName ? [{ item: templateItem("class.venue.name") }] : []),
    ...paths.map((path) => ({ item: templateItem(path) })),
    ...googleBackModules(event).map((module) => ({
      item: templateItem(`class.textModulesData['${module.id}']`),
    })),
    ...customTextModules(event.settings.googleClassOptions.textModulesData)
      .filter((module) => typeof module.id === "string" && /^[A-Za-z0-9_-]+$/.test(module.id))
      .map((module) => ({ item: templateItem(`class.textModulesData['${module.id}']`) })),
    ...googleLinks(event, "en").map((link) => ({
      item: templateItem(`object.linksModuleData.uris['${link.id}']`),
    })),
    { item: templateItem("object.ticketNumber") },
  ];
}

function classImages(event: GoogleEventConfig, eventName: string) {
  const { artwork } = event.settings;
  return {
    logo: walletImage(artwork.googleLogo?.url ?? config.GOOGLE_WALLET_LOGO_URL, "GPUL logo"),
    heroImage: walletImage(
      artwork.googleHero?.url ?? config.GOOGLE_WALLET_HERO_IMAGE_URL,
      `${eventName} artwork`,
    ),
    wideLogo: walletImage(
      artwork.googleWideLogo?.url ?? config.GOOGLE_WALLET_WIDE_LOGO_URL,
      `${eventName} wide logo`,
    ),
  };
}

function textModulePaths(event: GoogleEventConfig) {
  const visible = resolvePassFieldVisibility(event.pass_field_visibility);
  return [
    ...Object.entries(visible)
      .filter(([, shown]) => shown)
      .map(([key]) => `object.textModulesData['${key}']`),
    ...frontModules(event).map((module) => `object.textModulesData['${module.id}']`),
  ];
}

function eventTicketClass(event: GoogleEventConfig) {
  const eventName = event.name?.trim() || ORGANIZATION_NAME;
  const venueName = event.venue_name?.trim();
  const dateTime = eventDateTime(event);
  const { logo, heroImage, wideLogo } = classImages(event, eventName);
  const paths = textModulePaths(event);
  const cardRowTemplateInfos = cardRows(paths);
  const detailsItemInfos = detailsItems(event, dateTime, venueName, paths);

  const ticketClassId = eventTicketClassId(event);
  return {
    id: ticketClassId,
    eventName: localized(eventName),
    eventId: ticketClassId,
    issuerName: ORGANIZATION_NAME,
    reviewStatus: "UNDER_REVIEW",
    hexBackgroundColor: event.settings.backgroundColor,
    countryCode: "ES",
    linksModuleData: { uris: [] },
    appLinkData: googleAppLink(event.settings),
    dateTime: Object.keys(dateTime).length > 0 ? dateTime : null,
    // The template reads EventVenue for its title; no postal address is stored, so the venue
    // name fills the required address.
    venue: venueName ? { name: localized(venueName), address: localized(venueName) } : null,
    logo: logo ?? null,
    heroImage: heroImage ?? null,
    wideLogo: wideLogo ?? null,
    classTemplateInfo: {
      cardTemplateOverride: { cardRowTemplateInfos },
      detailsTemplateOverride: { detailsItemInfos },
    },
    // `locations` is deprecated by Google but is the only shape that fits a name plus
    // coordinates.
    locations: hasVenueCoordinates(event)
      ? [{ latitude: event.venue_latitude, longitude: event.venue_longitude }]
      : [],
    ...event.settings.googleClassOptions,
    localizedIssuerName:
      event.settings.googleClassOptions.localizedIssuerName ??
      localized(configuredIssuerName(event.settings.googleClassOptions)),
    textModulesData: mergeTextModules(
      googleBackModules(event),
      event.settings.googleClassOptions.textModulesData,
    ),
  };
}

interface GooglePassContent {
  fullName: string;
  barcode: string;
  event: GoogleEventConfig;
  role: string;
  university: string | null;
  email: string;
  language: string;
}
function googleBackModules(event: GoogleEventConfig) {
  const labels = resolvePassFieldLabels(event.pass_field_labels);
  const fields = [
    { label: labels.event, value: event.name?.trim() || ORGANIZATION_NAME },
    ...(event.venue_name ? [{ label: labels.location, value: event.venue_name }] : []),
    ...event.pass_back_fields.filter((field) => !safeWalletLink(field.value)),
    { label: labels.organizedBy, value: ORGANIZATION_NAME },
  ];
  // H28: Google displays at most ten text modules per class/object.
  const modules = fields
    .slice(0, 9)
    .map((field, i) => ({ id: `back_${i}`, header: field.label, body: field.value }));
  if (fields.length > 9)
    modules.push({
      id: "back_more",
      header: fields[9]!.label,
      body: fields
        .slice(9)
        .map((field) => `${field.label}: ${field.value}`)
        .join("\n\n"),
    });
  return modules;
}
function googleLinks(event: GoogleEventConfig, language: string) {
  const labels =
    WALLET_ACTION_LABELS[language as keyof typeof WALLET_ACTION_LABELS] ?? WALLET_ACTION_LABELS.en;
  const directions = event.settings.showDirections
    ? venueDirections(event.venue_latitude, event.venue_longitude, event.venue_name, "google")
    : null;
  return [
    ...(directions ? [{ id: "directions", uri: directions, description: labels.directions }] : []),
    { id: "website", uri: event.settings.websiteUrl, description: labels.website },
    { id: "android_app", uri: event.settings.androidStoreUrl, description: "Google Play" },
    ...(event.settings.showSchedule
      ? [{ id: "schedule", uri: event.settings.scheduleUrl, description: labels.schedule }]
      : []),
    ...event.pass_back_fields.flatMap((field, i) => {
      const uri = safeWalletLink(field.value);
      return uri ? [{ id: `custom_${i}`, uri, description: field.label }] : [];
    }),
  ];
}
function googleAppLink(settings: WalletSettings) {
  return {
    androidAppLinkInfo: { appTarget: { packageName: settings.androidPackageName } },
    webAppLinkInfo: {
      appTarget: { targetUri: { uri: settings.websiteUrl, description: "Open hackOS" } },
    },
    displayText: localized("Open hackOS"),
  };
}
// H28: admin-defined front rows live on each object (≤5 holder + ≤4 custom
// stays inside Google's ten text modules) so badges carry them too.
function frontModules(event: GoogleEventConfig) {
  return event.pass_front_fields.map((field, i) => ({
    id: `front_${i}`,
    header: field.label,
    body: field.value,
  }));
}
function personalModules(content: GooglePassContent, purpose: Purpose) {
  const labels = resolvePassFieldLabels(content.event.pass_field_labels);
  const visible = resolvePassFieldVisibility(content.event.pass_field_visibility);
  const values = {
    participant: content.fullName,
    role: content.role,
    passType: purpose === "ticket" ? labels.ticketValue : labels.badgeValue,
    university: content.university,
    email: content.email,
  };
  return [
    ...Object.entries(values).flatMap(([key, value]) =>
      visible[key as keyof typeof visible] && value
        ? [{ id: key, header: labels[key as keyof typeof labels], body: value }]
        : [],
    ),
    ...frontModules(content.event),
  ];
}
function detailImageModules(settings: WalletSettings) {
  const detail = settings.artwork.googleDetail;
  return detail
    ? [{ id: "detail_image", mainImage: walletImage(detail.url, "Event details") }]
    : [];
}
function eventTicketObject(
  objectId: string,
  pass: { serial_number: string },
  content: GooglePassContent,
) {
  const visible = resolvePassFieldVisibility(content.event.pass_field_visibility);
  const labels = resolvePassFieldLabels(content.event.pass_field_labels);
  return {
    id: objectId,
    classId: eventTicketClassId(content.event),
    state: "ACTIVE",
    ...(visible.participant && content.fullName ? { ticketHolderName: content.fullName } : {}),
    ticketNumber: pass.serial_number,
    ...(visible.passType && labels.ticketValue.trim()
      ? { ticketType: localized(labels.ticketValue) }
      : {}),
    hexBackgroundColor: content.event.settings.backgroundColor,
    linksModuleData: { uris: googleLinks(content.event, content.language) },
    barcode: { type: "QR_CODE", value: content.barcode },
    validTimeInterval: validTimeInterval(content.event).validTimeInterval ?? null,
    appLinkData: googleAppLink(content.event.settings),
    imageModulesData: detailImageModules(content.event.settings),
    ...content.event.settings.googleObjectOptions,
    textModulesData: mergeTextModules(
      personalModules(content, "ticket"),
      content.event.settings.googleObjectOptions.textModulesData,
    ),
  };
}
function genericObject(objectId: string, purpose: Purpose, content: GooglePassContent) {
  const labels = resolvePassFieldLabels(content.event.pass_field_labels);
  return {
    id: objectId,
    classId: classId(purpose, content.event),
    state: "ACTIVE",
    cardTitle: localized(content.event.name?.trim() || ORGANIZATION_NAME),
    header: localized(purpose === "ticket" ? labels.ticketValue : labels.badgeValue),
    hexBackgroundColor: content.event.settings.backgroundColor,
    linksModuleData: { uris: googleLinks(content.event, content.language) },
    logo:
      walletImage(
        content.event.settings.artwork.googleLogo?.url ?? config.GOOGLE_WALLET_LOGO_URL,
        "Logo",
      ) ?? null,
    heroImage:
      walletImage(
        content.event.settings.artwork.googleHero?.url ?? config.GOOGLE_WALLET_HERO_IMAGE_URL,
        "Event artwork",
      ) ?? null,
    barcode: { type: "QR_CODE", value: content.barcode },
    appLinkData: googleAppLink(content.event.settings),
    imageModulesData: detailImageModules(content.event.settings),
    ...content.event.settings.googleObjectOptions,
    textModulesData: mergeTextModules(
      personalModules(content, purpose),
      content.event.settings.googleObjectOptions.textModulesData,
    ),
  };
}
async function passContent(
  userId: number,
  purpose: Purpose,
  eventKey: string,
): Promise<GooglePassContent> {
  const { rows } = await pool.query(
    `SELECT u.name, u.surname, u.badge_id, un.name AS university, u.email, u.language, t.token
    FROM users u LEFT JOIN tickets t ON t.user_id=u.id AND t.event_key=$2 LEFT JOIN universities un ON un.id=${userUniversityIdSql("u.id")} WHERE u.id=$1 AND u.account_state='active'`,
    [userId, eventKey],
  );
  const user = rows[0];
  if (!user) throw new NotFoundError("User not found");
  return {
    ...resolvePassIdentity(user, userId, purpose),
    university: user.university,
    email: user.email,
    language: user.language,
    role: (await getHighestVisibleRoleName(pool, userId)) ?? "Unassigned",
    event: await readEventConfig(eventKey),
  };
}

/** H28 */
export async function buildGoogleSaveUrl(userId: number, purpose: Purpose): Promise<string> {
  requireConfigured();

  const googleObjectType: GoogleObjectType = purpose === "ticket" ? "event_ticket" : "generic";
  const objectId = `${config.GOOGLE_WALLET_ISSUER_ID}.${purpose}_${randomBytes(16).toString("hex")}`;
  const { pass, retiredPassIds } = await ensureGooglePassRecord(
    userId,
    purpose,
    objectId,
    googleObjectType,
  );
  if (retiredPassIds.length > 0) {
    await enqueueWalletSync(retiredPassIds);
  }
  const content = await passContent(userId, purpose, pass.event_key);

  // H28: content goes through REST and the JWT carries only ids, so it cannot exceed Google's
  // URL length limit.
  await refreshGooglePassObject(pass, content);
  const payload =
    purpose === "ticket"
      ? { eventTicketObjects: [{ id: pass.google_object_id ?? objectId }] }
      : { genericObjects: [{ id: pass.google_object_id ?? objectId }] };

  const jwt = signJwt({
    iss: config.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL,
    aud: "google",
    typ: "savetowallet",
    iat: Math.floor(Date.now() / 1000),
    origins: [new URL(config.WEB_URL).origin],
    payload,
  });
  return `https://pay.google.com/gp/v/save/${jwt}`;
}

let cachedToken: { token: string; expiresAt: number } | null = null;
let tokenRequest: Promise<string> | null = null;

async function requestAccessToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const assertion = signJwt({
    iss: config.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL,
    scope: OAUTH_SCOPE,
    aud: OAUTH_TOKEN_URL,
    iat: now,
    exp: now + 3600,
  });

  const res = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Google OAuth token request failed: ${res.status} ${body}`);
  }
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { token: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
  return cachedToken.token;
}

/** A failed exchange is not cached. */
async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt - 60_000 > Date.now()) return cachedToken.token;
  tokenRequest ??= requestAccessToken().finally(() => {
    tokenRequest = null;
  });
  return tokenRequest;
}

/**
 * H28: skips re-PATCHing a class body Google acknowledged within the TTL. Explicit refreshes
 * bypass the memo, so a settings edit always reaches Google; the TTL bounds how long an
 * out-of-band change (console, another instance) stays unrepaired. PATCHes are serialized per
 * class so the memo matches the last write, and it is dropped on failure or 404.
 */
const CLASS_SYNC_TTL_MS = 5 * 60_000;
interface ClassSyncState {
  syncedFingerprint: string | null;
  syncedAt: number;
  pending: number;
  lastQueued: { fingerprint: string; promise: Promise<void> } | null;
  /** Never rejects. */
  tail: Promise<void>;
}
const classSyncStates = new Map<string, ClassSyncState>();

function fingerprintOf(body: unknown): string {
  return createHash("sha256").update(JSON.stringify(body)).digest("hex");
}

/** `apply` resolves false on a 404 no-op. */
async function syncClass(
  key: string,
  body: unknown,
  apply: () => Promise<boolean>,
  { force = false }: { force?: boolean } = {},
): Promise<void> {
  const fingerprint = fingerprintOf(body);
  let state = classSyncStates.get(key);
  if (!state) {
    state = {
      syncedFingerprint: null,
      syncedAt: 0,
      pending: 0,
      lastQueued: null,
      tail: Promise.resolve(),
    };
    classSyncStates.set(key, state);
  }
  const current = state;
  if (!force) {
    if (
      current.pending === 0 &&
      current.syncedFingerprint === fingerprint &&
      Date.now() - current.syncedAt < CLASS_SYNC_TTL_MS
    )
      return;
    // The same body is queued last, so awaiting it equals writing.
    if (current.pending > 0 && current.lastQueued?.fingerprint === fingerprint)
      return current.lastQueued.promise;
  }

  current.pending += 1;
  const attempt = current.tail.then(async () => {
    try {
      const applied = await apply();
      current.syncedFingerprint = applied ? fingerprint : null;
      current.syncedAt = Date.now();
    } catch (err) {
      current.syncedFingerprint = null;
      throw err;
    } finally {
      current.pending -= 1;
    }
  });
  current.lastQueued = { fingerprint, promise: attempt };
  current.tail = attempt.catch(() => {});
  return attempt;
}

/**
 * H28: Google propagates the class to all saved objects. A 404 means nobody saved a ticket yet.
 */
export async function refreshGoogleEventTicketClass(eventKey?: string): Promise<void> {
  requireConfigured();
  const event = await readEventConfig(eventKey);
  const ticketClassId = eventTicketClassId(event);
  const { reviewStatus: _reviewStatus, ...body } = eventTicketClass(event);
  await syncClass(ticketClassId, body, () => patchEventTicketClass(ticketClassId, body), {
    force: true,
  });
}

async function patchEventTicketClass(
  ticketClassId: string,
  body: Record<string, unknown>,
): Promise<boolean> {
  const token = await getAccessToken();
  const url = `${WALLET_API_BASE}/eventTicketClass/${ticketClassId}`;
  const request = (payload: unknown) =>
    fetch(url, {
      method: "PATCH",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
  let res = await request(body);
  if (res.status === 404) return false;
  if (!res.ok) {
    const responseBody = await res.text().catch(() => "");
    if (
      res.status === 400 &&
      /invalid review status/i.test(responseBody) &&
      /approved/i.test(responseBody)
    ) {
      res = await request({ ...body, reviewStatus: "UNDER_REVIEW" });
      if (res.ok) return true;
      const retryBody = await res.text().catch(() => "");
      throw new Error(`Google Wallet event ticket class update failed: ${res.status} ${retryBody}`);
    }
    throw new Error(
      `Google Wallet event ticket class update failed: ${res.status} ${responseBody}`,
    );
  }
  return true;
}

/** H28 */
export async function expireGoogleObject(
  objectId: string,
  objectType: GoogleObjectType = "generic",
): Promise<void> {
  requireConfigured();
  const token = await getAccessToken();
  const resource = objectType === "event_ticket" ? "eventTicketObject" : "genericObject";
  const res = await fetch(`${WALLET_API_BASE}/${resource}/${encodeURIComponent(objectId)}`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ state: "EXPIRED" }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Google Wallet object update failed: ${res.status} ${body}`);
  }
}

export async function refreshGooglePassObject(
  pass: {
    google_object_id: string | null;
    google_object_type: GoogleObjectType | null;
    user_id: number;
    purpose: Purpose;
    serial_number: string;
    event_key?: string;
  },
  content?: GooglePassContent,
): Promise<void> {
  requireConfigured();
  if (!pass.google_object_id) return;
  const data =
    content ??
    (await passContent(
      pass.user_id,
      pass.purpose,
      pass.event_key ?? (await readEventConfig()).event_key,
    ));
  if (pass.google_object_type === "event_ticket") {
    if (content) {
      const ticketClassId = eventTicketClassId(data.event);
      const { reviewStatus: _reviewStatus, ...classBody } = eventTicketClass(data.event);
      await syncClass(ticketClassId, classBody, async () => {
        if (await patchEventTicketClass(ticketClassId, classBody)) return true;
        if (!data.event.google_class_per_edition) return false;
        await upsertGoogleResource("eventTicketClass", ticketClassId, {
          ...classBody,
          reviewStatus: "UNDER_REVIEW",
        });
        return true;
      });
    }
    await upsertGoogleResource(
      "eventTicketObject",
      pass.google_object_id,
      eventTicketObject(pass.google_object_id, pass, data),
    );
  } else {
    const genericClassId = classId(pass.purpose, data.event);
    const genericClassBody = {
      ...genericClass(pass.purpose, data.event),
      ...data.event.settings.googleClassOptions,
      textModulesData: mergeTextModules(
        googleBackModules(data.event),
        data.event.settings.googleClassOptions.textModulesData,
      ),
    };
    const sync = () =>
      upsertGoogleResource("genericClass", genericClassId, genericClassBody).then(() => true);
    if (content) await syncClass(genericClassId, genericClassBody, sync);
    else await syncClass(genericClassId, genericClassBody, sync, { force: true });
    await upsertGoogleResource(
      "genericObject",
      pass.google_object_id,
      genericObject(pass.google_object_id, pass.purpose, data),
    );
  }
}
async function upsertGoogleResource(resource: string, id: string, body: unknown): Promise<void> {
  const token = await getAccessToken();
  const options = {
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  };
  let response = await fetch(`${WALLET_API_BASE}/${resource}/${encodeURIComponent(id)}`, {
    ...options,
    method: "PATCH",
  });
  if (response.status === 404) {
    // PATCH clears a field with null, but inserts must omit optional nulls.
    const insertBody = Object.fromEntries(
      Object.entries(body as Record<string, unknown>).filter(([, value]) => value !== null),
    );
    response = await fetch(`${WALLET_API_BASE}/${resource}`, {
      ...options,
      method: "POST",
      body: JSON.stringify(insertBody),
    });
  }
  if (!response.ok)
    throw new Error(
      `Google Wallet ${resource} update failed: ${response.status} ${await response.text()}`,
    );
}
export async function sendGoogleWalletAlert(
  objectId: string,
  objectType: GoogleObjectType,
  messageId: string,
  alert: WalletAlert[keyof WalletAlert],
): Promise<void> {
  requireConfigured();
  const token = await getAccessToken();
  const resource = objectType === "event_ticket" ? "eventTicketObject" : "genericObject";
  const url = `${WALLET_API_BASE}/${resource}/${encodeURIComponent(objectId)}`;
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  // H28: a retry after an interrupted response must not duplicate an alert.
  const current = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
  if (!current.ok) throw new Error(`Google Wallet alert lookup failed: ${current.status}`);
  const saved = (await current.json()) as { messages?: { id?: string }[] };
  if (saved.messages?.some((message) => message.id === messageId)) return;
  const response = await fetch(`${url}/addMessage`, {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({
      message: {
        id: messageId,
        header: alert.title,
        body: alert.body,
        messageType: "TEXT_AND_NOTIFY",
      },
    }),
  });
  if (!response.ok)
    throw new Error(`Google Wallet alert failed: ${response.status} ${await response.text()}`);
}
