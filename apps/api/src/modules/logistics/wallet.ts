import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { EVENTS } from "@hackos/shared/events";
import {
  resolvePassFieldLabels,
  resolvePassFieldVisibility,
} from "@hackos/shared/wallet-pass-labels";
import { WALLET_ACTION_LABELS } from "@hackos/shared/wallet-settings";
import type { preHandlerHookHandler } from "fastify";
import { config } from "../../config.js";
import { pool, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import {
  BadRequestError,
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
} from "../../lib/errors.js";
import { broadcast } from "../../lib/sse.js";
import { userUniversityIdSql } from "../../lib/user-university.js";
import { getHighestVisibleRoleName, hasEventAccess } from "../identity/role.js";
import { logisticsTopicForFixture } from "./active-broadcast.js";
import {
  ensurePassRecord,
  PASS_TYPE_IDENTIFIER,
  type PassRow,
  type Purpose,
  resolvePassIdentity,
} from "./wallet-passes.js";
import {
  hexToRgb,
  readWalletArtwork,
  readWalletSettings,
  safeWalletLink,
  venueDirections,
} from "./wallet-settings.js";

// users.language is 'en' | 'es' | 'gl' (baseline schema) — the pass header's
// month abbreviation follows the holder's language (H28).
const PASS_LOCALES: Record<string, string> = { en: "en-GB", es: "es-ES", gl: "gl-ES" };

const execFileAsync = promisify(execFile);
const TEAM_IDENTIFIER = config.APPLE_TEAM_IDENTIFIER ?? "LOCALTEAM";
const ORGANIZATION_NAME = config.APPLE_PASS_ORGANIZATION;
// Resolved from cwd, not import.meta.url: tsup bundles this module into a
// single dist/server.js, which flattens its path depth relative to the
// package root differently than the unbundled dev (tsx) run does. cwd is
// the package root in both (pnpm --filter sets it in dev, WORKDIR /app in
// prod), so it's the one thing that's consistent across both.
const ASSETS_DIR = join(process.cwd(), "assets", "apple-wallet");
// PassKit silently refuses to install a pass whose bundle has no icon —
// the "Add to Wallet" system prompt only checks the response's MIME type,
// so a bundle missing icon.png still returns 200 but nothing ever appears.
// logo/strip are optional visuals (carried over from the reference pkpass
// generator this replaces) but embedded the same way. Keep the three strip
// resolutions in the bundle: Wallet chooses the matching asset per device
// scale, and falls back to a lower-resolution file only when necessary.
const PASS_IMAGE_FILES = [
  "icon.png",
  "icon@2x.png",
  "icon@3x.png",
  "logo.png",
  "logo@2x.png",
  "strip.png",
  "strip@2x.png",
  "strip@3x.png",
];

function appleAuthToken(header: string | undefined): string {
  const prefix = "ApplePass ";
  if (!header?.startsWith(prefix)) throw new UnauthorizedError();
  return header.slice(prefix.length);
}

/**
 * PassKit never has a hackOS browser session. Its `ApplePass` credential is
 * the pass-scoped web-service token embedded in the signed pass instead.
 */
export const requireAppleWebServiceToken: preHandlerHookHandler = async (req) => {
  const token = appleAuthToken(req.headers.authorization);
  const { rowCount } = await pool.query(
    `SELECT 1 FROM wallet_passes
      WHERE platform = 'apple' AND authentication_token = $1
        AND EXISTS (SELECT 1 FROM users u WHERE u.id = wallet_passes.user_id
          AND u.anonymized_at IS NULL
          AND (u.account_state = 'active'
            OR (u.account_state = 'removal_pending' AND wallet_passes.status = 'voided')))`,
    [token],
  );
  if (rowCount === 0) throw new UnauthorizedError();
};

async function requirePassBySerial(
  serialNumber: string,
  authorization?: string,
  allowPendingVoid = false,
): Promise<PassRow> {
  const token = appleAuthToken(authorization);
  const statePredicate = allowPendingVoid
    ? "u.anonymized_at IS NULL AND (u.account_state = 'active' OR (u.account_state = 'removal_pending' AND wallet_passes.status = 'voided'))"
    : "u.account_state = 'active' AND u.anonymized_at IS NULL";
  const { rows } = await pool.query(
    `SELECT id, user_id, purpose, platform, serial_number, authentication_token,
            google_object_id, google_object_type, status, update_tag
       FROM wallet_passes
      WHERE platform = 'apple' AND serial_number = $1 AND authentication_token = $2
        AND EXISTS (SELECT 1 FROM users u WHERE u.id = wallet_passes.user_id
          AND ${statePredicate})`,
    [serialNumber, token],
  );
  if (!rows[0]) throw new UnauthorizedError();
  return rows[0];
}

async function assertPassIssuable(
  pass: PassRow,
  holder: { token: string | null; badge_id: string | null },
): Promise<void> {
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

/**
 * Top corner of the pass, left-aligned within its field. Tickets: doors-open
 * time + date ("6 feb 2026", month abbreviated in the holder's language).
 * Badges are not date-bound, so they say BADGE (the admin-customizable
 * badgeValue caption, uppercased) instead of a date.
 */
function passHeaderFields(
  purpose: string,
  startsAt: Date | null,
  badgeValue: string,
  locale: string,
  timezone: string,
) {
  if (purpose === "badge") {
    return [
      { key: "badge", value: badgeValue.toUpperCase(), textAlignment: "PKTextAlignmentLeft" },
    ];
  }
  if (!startsAt) return [];
  // Composed by hand ("20 feb, 2026") instead of toLocaleDateString: es/gl
  // locale styles insert prepositions ("6 de feb. de 2026") that overflow the
  // header field; only the month abbreviation itself is localized.
  const day = startsAt.toLocaleString(locale, { day: "numeric", timeZone: timezone });
  const month = startsAt
    .toLocaleString(locale, { month: "short", timeZone: timezone })
    .replace(/\./g, "");
  const year = startsAt.toLocaleString(locale, { year: "numeric", timeZone: timezone });
  return [
    {
      key: "when",
      label: startsAt.toLocaleTimeString(locale, {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: timezone,
      }),
      value: `${day} ${month}, ${year}`,
      textAlignment: "PKTextAlignmentLeft",
    },
  ];
}

async function passPayload(pass: PassRow) {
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
  const u = rows[0];
  if (!u) throw new NotFoundError("User not found");
  const revoked = pass.status === "voided";
  if (!revoked) await assertPassIssuable(pass, u);

  const { rows: eventRows } = await pool.query(
    `SELECT name, tagline, timezone, event_starts_at, event_ends_at, hacking_starts_at,
            venue_name, venue_latitude, venue_longitude,
            pass_front_fields, pass_back_fields, pass_field_labels, pass_field_visibility
       FROM event_config WHERE id = 1`,
  );
  const event = eventRows[0];
  const settings = await readWalletSettings();
  const actionLabels =
    WALLET_ACTION_LABELS[u.language as keyof typeof WALLET_ACTION_LABELS] ??
    WALLET_ACTION_LABELS.en;
  const directionsUrl = settings.showDirections
    ? venueDirections(
        event?.venue_latitude ?? null,
        event?.venue_longitude ?? null,
        event?.venue_name ?? null,
        "apple",
      )
    : null;
  const scheduleUrl = settings.scheduleUrl;
  const { rows: alertRows } = revoked
    ? { rows: [] }
    : await pool.query(
        `SELECT o.translations FROM wallet_operation_passes d JOIN wallet_operations o ON o.id=d.operation_id WHERE d.pass_id=$1 AND o.kind='alert' ORDER BY o.created_at DESC, o.id DESC LIMIT 1`,
        [pass.id],
      );
  const alert = alertRows[0]?.translations?.[u.language] ?? alertRows[0]?.translations?.en;
  const eventName = event?.name || ORGANIZATION_NAME;
  // The time printed on the pass is when attendees can arrive (doors open,
  // event_starts_at) — NOT hacking_starts_at, which is the countdown clock.
  // Falls back to the hacking start so passes issued before event_starts_at
  // is configured still carry a date.
  const startsAtRaw = event?.event_starts_at ?? event?.hacking_starts_at;
  const startsAt: Date | null = startsAtRaw ? new Date(startsAtRaw) : null;
  // When the event ends (multi-day aware, distinct from hacking_ends_at):
  // becomes the pass's expirationDate so Wallet stops surfacing it afterwards.
  const endsAt: Date | null = event?.event_ends_at ? new Date(event.event_ends_at) : null;
  const timezone = event?.timezone || "UTC";
  const venueName: string | null = event?.venue_name ?? null;
  const venueLatitude: number | null = event?.venue_latitude ?? null;
  const venueLongitude: number | null = event?.venue_longitude ?? null;
  const passFrontFields: { label: string; value: string }[] = event?.pass_front_fields ?? [];
  const passBackFields: { label: string; value: string }[] = event?.pass_back_fields ?? [];
  const labels = resolvePassFieldLabels(event?.pass_field_labels);
  const visible = resolvePassFieldVisibility(event?.pass_field_visibility);

  // A pending account is allowed to fetch one already-voided pass only so
  // Apple Wallet can receive its revocation update. That response must not
  // be a last copy of the person's name, email, university, badge or ticket
  // token. The database row is still present during the external-cleanup
  // phase, so sanitize at the payload boundary as well as deleting it later.
  const { fullName, barcode } = revoked
    ? { fullName: "Pass revoked", barcode: "REVOKED" }
    : resolvePassIdentity(u, pass.user_id, pass.purpose);
  // H8 full-replacement: the pass's "role" field is simply the holder's
  // highest-visible role name — no separate badge_category bucket. A holder
  // with no visible role at all (e.g. a pure applicant) shows "Unassigned".
  const role = revoked
    ? "Closed"
    : ((await getHighestVisibleRoleName(pool, pass.user_id)) ?? "Unassigned");
  // No primaryFields: the embedded strip image already carries "hackUDC"
  // branding text, and PassKit renders primaryFields overlaid on the strip —
  // putting the name there made it visually collide with the artwork.
  // Every auto-filled field is behind an admin show/hide toggle (H28).
  const secondaryFields = revoked
    ? []
    : [
        ...(visible.participant
          ? [{ key: "name", label: labels.participant, value: fullName }]
          : []),
        ...(visible.role ? [{ key: "role", label: labels.role, value: role }] : []),
      ];
  const auxiliaryFields = [
    ...(!revoked && visible.passType
      ? [
          {
            key: "purpose",
            label: labels.passType,
            value: pass.purpose === "ticket" ? labels.ticketValue : labels.badgeValue,
          },
        ]
      : []),
    ...(!revoked && visible.university && u.university
      ? [{ key: "university", label: labels.university, value: u.university }]
      : []),
    ...(!revoked && visible.email && u.email
      ? [{ key: "email", label: labels.email, value: u.email }]
      : []),
    // H28: admin-defined front rows follow the auto-filled holder fields.
    ...(revoked
      ? []
      : passFrontFields.map((field, i) => ({
          key: `front-${i}`,
          label: field.label,
          value: field.value,
        }))),
  ];
  const backFields = [
    { key: "event", label: labels.event, value: eventName },
    ...(venueName ? [{ key: "venue", label: labels.location, value: venueName }] : []),
    ...passBackFields.map((field, i) => ({
      key: `custom-${i}`,
      label: field.label,
      value: field.value,
      ...(safeWalletLink(field.value)
        ? {
            attributedValue: `<a href="${escapeHtml(safeWalletLink(field.value)!)}">${escapeHtml(field.label)}</a>`,
          }
        : {}),
    })),
    { key: "org", label: labels.organizedBy, value: ORGANIZATION_NAME },
    ...(directionsUrl
      ? [
          {
            key: "directions",
            label: actionLabels.directions,
            value: directionsUrl,
            attributedValue: `<a href="${escapeHtml(directionsUrl)}">${escapeHtml(actionLabels.directions)}</a>`,
          },
        ]
      : []),
    ...(settings.showSchedule
      ? [
          {
            key: "schedule",
            label: actionLabels.schedule,
            value: scheduleUrl,
            attributedValue: `<a href="${escapeHtml(scheduleUrl)}">${escapeHtml(actionLabels.schedule)}</a>`,
          },
        ]
      : []),
    {
      key: "website",
      label: actionLabels.website,
      value: settings.websiteUrl,
      attributedValue: `<a href="${escapeHtml(settings.websiteUrl)}">${escapeHtml(actionLabels.website)}</a>`,
    },
    {
      key: "wallet-alert",
      label: alert?.title ?? actionLabels.alert,
      value: alert ? `${alert.title}: ${alert.body}` : "",
      changeMessage: "%@",
    },
  ];

  const locale = revoked ? "en-GB" : (PASS_LOCALES[u.language] ?? "en-GB");
  const headerFields = passHeaderFields(
    pass.purpose,
    startsAt,
    labels.badgeValue,
    locale,
    timezone,
  );

  const payload = {
    formatVersion: 1,
    // H28: iOS 27 featured actions; back links remain available on older OS versions.
    featuredActions: [
      ...(directionsUrl ? [{ identifier: "venue", type: "place", url: directionsUrl }] : []),
      ...(settings.showSchedule
        ? [{ identifier: "schedule", type: "viewSchedule", url: scheduleUrl }]
        : []),
    ],
    ...(pass.purpose === "ticket"
      ? {
          semantics: {
            eventType: "PKEventTypeConference",
            eventName,
            ...(venueName ? { venueName } : {}),
            ...(startsAt ? { eventStartDate: startsAt.toISOString() } : {}),
            ...(endsAt ? { eventEndDate: endsAt.toISOString() } : {}),
            ...(venueLatitude !== null && venueLongitude !== null
              ? { venueLocation: { latitude: venueLatitude, longitude: venueLongitude } }
              : {}),
          },
        }
      : {}),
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
    voided: pass.status === "voided",
    // Links the pass to the hackOS mobile app (H28): Wallet shows the app on
    // the back of the pass (Open/Get button) and tapping it deep-links via
    // the app scheme. appLaunchURL is ignored by PassKit unless
    // associatedStoreIdentifiers is present, so both ride the same guard.
    ...(settings.appleAppStoreId
      ? {
          associatedStoreIdentifiers: [settings.appleAppStoreId],
          appLaunchURL: `${config.MOBILE_APP_SCHEME}://`,
        }
      : {}),
    ...(startsAt ? { relevantDate: startsAt.toISOString() } : {}),
    ...(endsAt ? { expirationDate: endsAt.toISOString() } : {}),
    ...(venueLatitude !== null && venueLongitude !== null
      ? {
          locations: [
            {
              latitude: venueLatitude,
              longitude: venueLongitude,
              relevantText: venueName ?? "Present this pass at the venue entrance.",
            },
          ],
        }
      : {}),
    eventTicket: {
      ...(headerFields.length > 0 ? { headerFields } : {}),
      secondaryFields,
      auxiliaryFields,
      backFields,
    },
    barcode: {
      message: barcode,
      format: "PKBarcodeFormatQR",
      messageEncoding: "iso-8859-1",
    },
    barcodes: [
      {
        message: barcode,
        format: "PKBarcodeFormatQR",
        messageEncoding: "iso-8859-1",
      },
    ],
    // #030846 is used for labels/headers and #fafafa for values such as the
    // attendee name, email, role, and pass type, as specified by the pass
    // design. #a3d5ff is the material background.
    foregroundColor: hexToRgb(settings.foregroundColor),
    backgroundColor: hexToRgb(settings.backgroundColor),
    labelColor: hexToRgb(settings.labelColor),
    suppressStripShine: true,
  };
  const eventOptions = settings.appleOptions.eventTicket as
    | { backFields?: typeof backFields }
    | undefined;
  return {
    ...payload,
    ...settings.appleOptions,
    eventTicket: {
      ...payload.eventTicket,
      ...eventOptions,
      backFields: [
        ...(eventOptions?.backFields ?? backFields).filter((field) => field.key !== "wallet-alert"),
        backFields[backFields.length - 1]!,
      ],
    },
  };
}

export async function buildApplePass(
  userId: number | null,
  purpose: Purpose | null,
  lookup?: { passTypeIdentifier: string; serialNumber: string; authorization?: string },
): Promise<{
  pkpass: Buffer;
  modifiedAt: Date;
  passTypeIdentifier: string;
  serialNumber: string;
}> {
  if (lookup && lookup.passTypeIdentifier !== PASS_TYPE_IDENTIFIER) {
    throw new NotFoundError("Pass type not recognized");
  }
  let pass: PassRow;
  if (lookup) {
    // A pending account's already-voided pass must remain fetchable long
    // enough for Wallet to receive the revocation update. It cannot be used
    // to register a new device or obtain a fresh pass.
    pass = await requirePassBySerial(lookup.serialNumber, lookup.authorization, true);
  } else {
    if (userId == null || purpose == null) throw new UnauthorizedError();
    pass = await ensurePassRecord(userId, purpose, "apple");
  }
  if (pass.status === "voided" && !lookup) throw new BadRequestError("Pass has been voided");

  const passJson = JSON.stringify(await passPayload(pass));
  const settings = await readWalletSettings();
  const images = await Promise.all(
    PASS_IMAGE_FILES.map(async (name) => {
      const base = name.split("@")[0]!.split(".")[0];
      const slot = base === "icon" ? "appleIcon" : base === "logo" ? "appleLogo" : "appleStrip";
      const scale = name.includes("@3x") ? 3 : name.includes("@2x") ? 2 : 1;
      const artwork = settings.artwork[slot];
      return {
        name,
        data: artwork
          ? await readWalletArtwork(artwork.id, scale)
          : await readFile(join(ASSETS_DIR, name)),
      };
    }),
  );
  for (const [slot, file] of [
    ["appleBackground", "background"],
    ["appleThumbnail", "thumbnail"],
    ["appleFooter", "footer"],
  ] as const) {
    const asset = settings.artwork[slot];
    if (asset)
      for (const scale of [1, 2, 3])
        images.push({
          name: `${file}${scale === 1 ? "" : `@${scale}x`}.png`,
          data: await readWalletArtwork(asset.id, scale),
        });
  }
  const manifest: Record<string, string> = {
    "pass.json": createHash("sha1").update(passJson).digest("hex"),
  };
  for (const image of images)
    manifest[image.name] = createHash("sha1").update(image.data).digest("hex");
  const manifestJson = JSON.stringify(manifest);
  const signature = await signManifest(manifestJson);
  // modifiedAt drives the Last-Modified header on the webservice pass GET —
  // update_tag is integer epoch millis; an unparsable legacy tag
  // degrades to "now" (always modified) rather than breaking the fetch.
  const tagMillis = Number(pass.update_tag);
  const modifiedAt = Number.isFinite(tagMillis) ? new Date(tagMillis) : new Date();
  const pkpass = zipStore([
    { name: "pass.json", data: Buffer.from(passJson) },
    ...images,
    { name: "manifest.json", data: Buffer.from(manifestJson) },
    { name: "signature", data: signature },
  ]);
  return {
    pkpass,
    modifiedAt,
    passTypeIdentifier: PASS_TYPE_IDENTIFIER,
    serialNumber: pass.serial_number,
  };
}

function decodePem(base64: string): string {
  return Buffer.from(base64, "base64").toString("utf8");
}

/**
 * Signs the manifest with the configured Pass Type ID certificate. Never
 * returns an empty/invalid signature — an unconfigured or broken signing
 * setup throws explicitly (H28: "production cannot serve unsigned Apple
 * passes"), in every environment, not just production.
 */
async function signManifest(manifestJson: string): Promise<Buffer> {
  if (!config.appleWalletConfigured) {
    throw new ServiceUnavailableError(
      "Apple Wallet signing is not configured (APPLE_PASS_CERTIFICATE_PEM / APPLE_PASS_KEY_PEM / APPLE_WWDR_CERTIFICATE_PEM)",
    );
  }

  const dir = await mkdtemp(join(tmpdir(), "hackos-pass-"));
  try {
    const manifestPath = join(dir, "manifest.json");
    const signaturePath = join(dir, "signature");
    const certPath = join(dir, "cert.pem");
    const keyPath = join(dir, "key.pem");
    const wwdrPath = join(dir, "wwdr.pem");
    await writeFile(manifestPath, manifestJson);
    await writeFile(certPath, decodePem(config.APPLE_PASS_CERTIFICATE_PEM!), { mode: 0o600 });
    await writeFile(keyPath, decodePem(config.APPLE_PASS_KEY_PEM!), { mode: 0o600 });
    await writeFile(wwdrPath, decodePem(config.APPLE_WWDR_CERTIFICATE_PEM!), { mode: 0o600 });
    const passphraseArgs = config.APPLE_PASS_KEY_PASSPHRASE
      ? ["-passin", `pass:${config.APPLE_PASS_KEY_PASSPHRASE}`]
      : [];

    try {
      await execFileAsync("openssl", [
        "smime",
        "-binary",
        "-sign",
        "-certfile",
        wwdrPath,
        "-signer",
        certPath,
        "-inkey",
        keyPath,
        ...passphraseArgs,
        "-in",
        manifestPath,
        "-out",
        signaturePath,
        "-outform",
        "DER",
      ]);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        throw new ServiceUnavailableError(
          "openssl binary not found — install openssl in the runtime image to sign Apple passes",
        );
      }
      throw err;
    }
    return await readFile(signaturePath);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function registerAppleDevice(input: {
  deviceLibraryIdentifier: string;
  serialNumber: string;
  authorization?: string;
  pushToken: string;
}): Promise<boolean> {
  const pass = await requirePassBySerial(input.serialNumber, input.authorization);
  return withTransaction(async (client) => {
    // Serialize registration with removal. The pre-handler/initial lookup is
    // only credential validation; this lock is the authoritative state check
    // immediately before creating a device row.
    const active = await client.query(
      `SELECT 1 FROM users
        WHERE id = $1 AND account_state = 'active' AND anonymized_at IS NULL
        FOR UPDATE`,
      [pass.user_id],
    );
    if (active.rowCount === 0) throw new UnauthorizedError();
    const r = await client.query(
      `WITH previous AS (
         SELECT push_token FROM wallet_pass_devices
          WHERE pass_id = $1 AND device_library_identifier = $2
       )
       INSERT INTO wallet_pass_devices (pass_id, device_library_identifier, push_token)
       VALUES ($1, $2, $3)
       ON CONFLICT (pass_id, device_library_identifier)
       DO UPDATE SET push_token = EXCLUDED.push_token
       RETURNING (xmax = 0) AS inserted,
                 (SELECT push_token FROM previous) IS DISTINCT FROM $3 AS changed`,
      [pass.id, input.deviceLibraryIdentifier, input.pushToken],
    );
    const inserted = Boolean(r.rows[0]?.inserted);
    // H53: Wallet re-registers the same device repeatedly; only a new device
    // or a rotated push token is a change worth a row.
    if (inserted || r.rows[0]?.changed) {
      await audit(client, {
        actorId: pass.user_id,
        actorKind: "device",
        source: "device",
        entityType: "wallet_pass_device",
        entityId: pass.id,
        action: inserted ? "registered" : "updated",
        after: { userId: pass.user_id, passId: pass.id },
      });
    }
    return inserted;
  });
}

export async function unregisterAppleDevice(input: {
  deviceLibraryIdentifier: string;
  serialNumber: string;
  authorization?: string;
}): Promise<void> {
  const pass = await requirePassBySerial(input.serialNumber, input.authorization, true);
  await withTransaction(async (client) => {
    const r = await client.query(
      `DELETE FROM wallet_pass_devices
        WHERE pass_id = $1 AND device_library_identifier = $2
        RETURNING pass_id`,
      [pass.id, input.deviceLibraryIdentifier],
    );
    if ((r.rowCount ?? 0) > 0) {
      await audit(client, {
        actorId: pass.user_id,
        actorKind: "device",
        source: "device",
        entityType: "wallet_pass_device",
        entityId: pass.id,
        action: "unregistered",
        before: { userId: pass.user_id, passId: pass.id },
      });
    }
  });
}

export async function appleChangedSerials(input: {
  deviceLibraryIdentifier: string;
  passTypeIdentifier: string;
  passesUpdatedSince?: string;
}) {
  if (input.passTypeIdentifier !== PASS_TYPE_IDENTIFIER) throw new UnauthorizedError();
  // H28: Apple sends no pass token for collection polling. The device library
  // identifier is the shared secret; registration and pass downloads still
  // require their individual ApplePass credentials.
  const devicePass = await pool.query(
    `SELECT 1
       FROM wallet_pass_devices d
       JOIN wallet_passes wp ON wp.id = d.pass_id
      WHERE d.device_library_identifier = $1
        AND wp.platform = 'apple'
      LIMIT 1`,
    [input.deviceLibraryIdentifier],
  );
  if (devicePass.rowCount === 0) throw new UnauthorizedError();
  // update_tag is integer epoch millis and MUST be compared
  // numerically: older rows mixed seconds and milliseconds, and the
  // device echoes back whatever lastUpdated we sent it previously — a text
  // comparison across formats made this endpoint answer "nothing changed"
  // for passes that HAD changed, breaking both push-triggered refetches and
  // pull-to-refresh. A passesUpdatedSince we can't parse is treated as
  // "send everything" rather than erroring the poll.
  const since = Number(input.passesUpdatedSince);
  const sinceParam =
    input.passesUpdatedSince !== undefined && Number.isFinite(since) ? since : null;
  const { rows } = await pool.query(
    `SELECT wp.serial_number, wp.update_tag
       FROM wallet_pass_devices d
       JOIN wallet_passes wp ON wp.id = d.pass_id
      WHERE d.device_library_identifier = $1
        AND wp.platform = 'apple'
        AND ($2::double precision IS NULL OR wp.update_tag::double precision > $2)
      ORDER BY wp.serial_number`,
    [input.deviceLibraryIdentifier, sinceParam],
  );
  const serialNumbers = rows.map((r: { serial_number: string }) => r.serial_number);
  const lastUpdated =
    rows.length > 0
      ? String(Math.max(...rows.map((r: { update_tag: string }) => Number(r.update_tag))))
      : (input.passesUpdatedSince ?? Date.now().toString());
  return { lastUpdated, serialNumbers };
}

const APPLE_LOG_MAX_LINES = 50;
const APPLE_LOG_MAX_LINE_LENGTH = 1000;

export async function appleLog(logs: string[], authorization?: string) {
  // Wallet reports its client-side errors here (bad webServiceURL, auth
  // failures, refused updates...) — printing them is the only visibility we
  // get into why a device isn't updating.
  // The route is unauthenticated (PassKit sends no credential), so bound what
  // a caller can print and quote each line so it cannot forge log entries.
  for (const line of logs.slice(0, APPLE_LOG_MAX_LINES))
    console.warn("wallet: device log:", JSON.stringify(line.slice(0, APPLE_LOG_MAX_LINE_LENGTH)));
  if (!authorization?.startsWith("ApplePass ")) return {};
  const token = appleAuthToken(authorization);
  const { rows } = await pool.query<{ is_test_account: boolean }>(
    `SELECT u.is_test_account
       FROM wallet_passes wp
       JOIN users u ON u.id = wp.user_id
      WHERE wp.platform = 'apple' AND wp.authentication_token = $1
        AND u.anonymized_at IS NULL
      LIMIT 1`,
    [token],
  );
  // An unknown or finalized pass gets no broadcast: never fall back to a
  // global topic that could expose a synthetic batch to real operators.
  if (!rows[0]) return {};
  await broadcast(
    logisticsTopicForFixture(rows[0].is_test_account === true),
    EVENTS.LOGISTICS_WALLET_PASS_UPDATED,
    {
      source: "apple-log",
      count: logs.length,
    },
  );
  return {};
}

const CRC_TABLE = new Uint32Array(256).map((_, i) => {
  let c = i;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function zipStore(files: Array<{ name: string; data: Buffer }>): Buffer {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const name = Buffer.from(file.name);
    const crc = crc32(file.data);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(file.data.length, 18);
    localHeader.writeUInt32LE(file.data.length, 22);
    localHeader.writeUInt16LE(name.length, 26);
    local.push(localHeader, name, file.data);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(file.data.length, 20);
    centralHeader.writeUInt32LE(file.data.length, 24);
    centralHeader.writeUInt16LE(name.length, 28);
    centralHeader.writeUInt32LE(offset, 42);
    central.push(centralHeader, name);
    offset += localHeader.length + name.length + file.data.length;
  }

  const centralOffset = offset;
  const centralSize = central.reduce((sum, b) => sum + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(centralOffset, 16);
  return Buffer.concat([...local, ...central, end]);
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
  );
}
