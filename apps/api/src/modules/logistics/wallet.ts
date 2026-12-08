import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { EVENTS } from "@hackos/shared/events";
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
import { logisticsTopicForFixture } from "./active-broadcast.js";
import { passPayload } from "./wallet-apple-payload.js";
import {
  ensurePassRecord,
  PASS_TYPE_IDENTIFIER,
  type PassRow,
  type Purpose,
} from "./wallet-passes.js";
import { readWalletArtwork, readWalletSettings } from "./wallet-settings.js";

const execFileAsync = promisify(execFile);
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

type ApplePassLookup = {
  passTypeIdentifier: string;
  serialNumber: string;
  authorization?: string;
};

async function resolveApplePass(
  userId: number | null,
  purpose: Purpose | null,
  lookup?: ApplePassLookup,
): Promise<PassRow> {
  if (lookup) {
    if (lookup.passTypeIdentifier !== PASS_TYPE_IDENTIFIER) {
      throw new NotFoundError("Pass type not recognized");
    }
    // A pending account's already-voided pass must remain fetchable long
    // enough for Wallet to receive the revocation update. It cannot be used
    // to register a new device or obtain a fresh pass.
    return requirePassBySerial(lookup.serialNumber, lookup.authorization, true);
  }
  if (userId == null || purpose == null) throw new UnauthorizedError();
  const pass = await ensurePassRecord(userId, purpose, "apple");
  if (pass.status === "voided") throw new BadRequestError("Pass has been voided");
  return pass;
}

type WalletArtwork = Awaited<ReturnType<typeof readWalletSettings>>["artwork"];

const PASS_IMAGE_SLOTS = {
  icon: "appleIcon",
  logo: "appleLogo",
  strip: "appleStrip",
} as const;

const OPTIONAL_PASS_IMAGES = [
  ["appleBackground", "background"],
  ["appleThumbnail", "thumbnail"],
  ["appleFooter", "footer"],
] as const;

async function bundledPassImage(name: string, artwork: WalletArtwork) {
  const [, base, scale] = /^([a-z]+)(?:@(\d)x)?\.png$/.exec(name)!;
  const asset = artwork[PASS_IMAGE_SLOTS[base as keyof typeof PASS_IMAGE_SLOTS]];
  return {
    name,
    data: asset
      ? await readWalletArtwork(asset.id, Number(scale ?? 1))
      : await readFile(join(ASSETS_DIR, name)),
  };
}

async function loadPassImages(artwork: WalletArtwork) {
  const images = await Promise.all(PASS_IMAGE_FILES.map((name) => bundledPassImage(name, artwork)));
  for (const [slot, file] of OPTIONAL_PASS_IMAGES) {
    const asset = artwork[slot];
    if (!asset) continue;
    for (const scale of [1, 2, 3])
      images.push({
        name: `${file}${scale === 1 ? "" : `@${scale}x`}.png`,
        data: await readWalletArtwork(asset.id, scale),
      });
  }
  return images;
}

function manifestFor(files: { name: string; data: string | Buffer }[]): string {
  return JSON.stringify(
    Object.fromEntries(
      // Apple's PKPass format mandates SHA-1 manifest digests.
      files.map((file) => [file.name, createHash("sha1").update(file.data).digest("hex")]), // NOSONAR
    ),
  );
}

// modifiedAt drives the Last-Modified header on the webservice pass GET:
// update_tag is integer epoch millis; an unparsable legacy tag degrades to
// "now" (always modified) rather than breaking the fetch.
function passModifiedAt(updateTag: PassRow["update_tag"]): Date {
  const tagMillis = Number(updateTag);
  return Number.isFinite(tagMillis) ? new Date(tagMillis) : new Date();
}

export async function buildApplePass(
  userId: number | null,
  purpose: Purpose | null,
  lookup?: ApplePassLookup,
): Promise<{
  pkpass: Buffer;
  modifiedAt: Date;
  passTypeIdentifier: string;
  serialNumber: string;
}> {
  const pass = await resolveApplePass(userId, purpose, lookup);
  const passJson = JSON.stringify(await passPayload(pass));
  const settings = await readWalletSettings();
  const images = await loadPassImages(settings.artwork);
  const manifestJson = manifestFor([{ name: "pass.json", data: passJson }, ...images]);
  const signature = await signManifest(manifestJson);
  const pkpass = zipStore([
    { name: "pass.json", data: Buffer.from(passJson) },
    ...images,
    { name: "manifest.json", data: Buffer.from(manifestJson) },
    { name: "signature", data: signature },
  ]);
  return {
    pkpass,
    modifiedAt: passModifiedAt(pass.update_tag),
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
