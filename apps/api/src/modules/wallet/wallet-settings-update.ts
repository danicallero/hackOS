import { randomUUID } from "node:crypto";
import {
  WALLET_ARTWORK_DIMENSIONS,
  type WalletArtworkScale,
  type WalletArtworkSlot,
  type WalletSettings,
} from "@hackos/shared/wallet-settings";
import sharp from "sharp";
import { pool, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import { putObject } from "../../lib/storage.js";
import { BadRequestError } from "../../runtime/errors.js";
import { bumpAllAppleWalletUpdateTags, listActiveWalletPassIds } from "./wallet-passes.js";
import { deploymentDefaults, ensureWalletSettings, readWalletSettings } from "./wallet-settings.js";
import { enqueueWalletSync } from "./wallet-sync-queue.js";

// H28: reads stay in wallet-settings.ts so provider builders never import wallet-sync.
async function assertRealOperator(actorId: number): Promise<void> {
  if (await isSyntheticOperator(pool, actorId))
    throw new BadRequestError("Review accounts cannot change event-wide Wallet settings");
}
export async function syncWalletSettings(): Promise<void> {
  const ids = await listActiveWalletPassIds();
  await enqueueWalletSync(ids, "refresh");
}
export async function saveWalletSettings(
  actorId: number,
  settings: Omit<WalletSettings, "artwork" | "artworkDefaults">,
): Promise<WalletSettings> {
  await assertRealOperator(actorId);
  const defaults = deploymentDefaults();
  const inherit = <T>(value: T, fallback: T): T | null =>
    JSON.stringify(value) === JSON.stringify(fallback) ? null : value;
  await withTransaction(async (client) => {
    await ensureWalletSettings(client);
    const { rows } = await client.query(
      `SELECT * FROM wallet_settings WHERE event_key = current_edition() FOR UPDATE`,
    );
    await client.query(
      `UPDATE wallet_settings SET background_color=$1, foreground_color=$2, label_color=$3,
      website_url=$4, show_directions=$5, show_schedule=$6,
      schedule_url=$7,apple_app_store_id=$8,android_package_name=$9,android_store_url=$10,
      apple_options=$11,google_class_options=$12,google_object_options=$13 WHERE event_key = current_edition()`,
      [
        inherit(settings.backgroundColor, defaults.backgroundColor),
        inherit(settings.foregroundColor, defaults.foregroundColor),
        inherit(settings.labelColor, defaults.labelColor),
        inherit(settings.websiteUrl, defaults.websiteUrl),
        inherit(settings.showDirections, defaults.showDirections),
        inherit(settings.showSchedule, defaults.showSchedule),
        inherit(settings.scheduleUrl, defaults.scheduleUrl),
        inherit(settings.appleAppStoreId, defaults.appleAppStoreId),
        inherit(settings.androidPackageName, defaults.androidPackageName),
        inherit(settings.androidStoreUrl, defaults.androidStoreUrl),
        inherit(settings.appleOptions, defaults.appleOptions),
        inherit(settings.googleClassOptions, defaults.googleClassOptions),
        inherit(settings.googleObjectOptions, defaults.googleObjectOptions),
      ],
    );
    await audit(client, {
      actorId,
      entityType: "wallet_settings",
      entityId: 1,
      action: "updated",
      before: rows[0],
      after: settings,
    });
    await bumpAllAppleWalletUpdateTags(client);
  });
  await syncWalletSettings();
  return readWalletSettings();
}
export async function resetWalletSettings(actorId: number): Promise<WalletSettings> {
  await assertRealOperator(actorId);
  await withTransaction(async (client) => {
    await ensureWalletSettings(client);
    const { rows } = await client.query(
      `SELECT * FROM wallet_settings WHERE event_key = current_edition() FOR UPDATE`,
    );
    await client.query(`UPDATE wallet_settings SET
      background_color=NULL, foreground_color=NULL, label_color=NULL,
      website_url=NULL, show_directions=NULL, show_schedule=NULL,
      schedule_url=NULL, apple_app_store_id=NULL, android_package_name=NULL,
      android_store_url=NULL, apple_options=NULL, google_class_options=NULL,
      google_object_options=NULL WHERE event_key = current_edition()`);
    await audit(client, {
      actorId,
      entityType: "wallet_settings",
      entityId: 1,
      action: "reset_to_environment",
      before: rows[0],
    });
    await bumpAllAppleWalletUpdateTags(client);
  });
  await syncWalletSettings();
  return readWalletSettings();
}
const UPLOAD_REJECTED = "Upload a PNG, JPEG, or WebP image under 5 MB and 20 megapixels";
const MAX_INPUT_PIXELS = 20_000_000;

type ArtworkSource = { scale: WalletArtworkScale; bytes: Buffer };

function artworkSources(
  slot: WalletArtworkSlot,
  files: Partial<Record<WalletArtworkScale, Buffer>>,
): ArtworkSource[] {
  const sources = Object.entries(files)
    .map(([scale, bytes]) => ({ scale: Number(scale) as WalletArtworkScale, bytes }))
    .filter((item): item is ArtworkSource => !!item.bytes);
  const onlyBaseScale = !slot.startsWith("apple");
  if (!sources.length || (onlyBaseScale && sources.some((item) => item.scale !== 1)))
    throw new BadRequestError("Choose an image");
  return sources;
}

async function assertSupportedImage(bytes: Buffer): Promise<void> {
  const metadata = await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
  if (!["png", "jpeg", "webp"].includes(metadata.format ?? "") || (metadata.pages ?? 1) > 1)
    throw new Error("Unsupported image");
}

async function normalizeArtwork(
  slot: WalletArtworkSlot,
  sources: ArtworkSource[],
  files: Partial<Record<WalletArtworkScale, Buffer>>,
): Promise<{ scale: number; bytes: Buffer }[]> {
  const { width, height } = WALLET_ARTWORK_DIMENSIONS[slot];
  const scales = slot.startsWith("apple") ? ([1, 2, 3] as const) : ([1] as const);
  const fit = slot.endsWith("Strip") || slot.endsWith("Hero") ? "cover" : "contain";
  try {
    for (const source of sources) await assertSupportedImage(source.bytes);
    const fallback = sources.reduce(
      (best, source) => (source.scale > best.scale ? source : best),
      sources[0]!,
    );
    const normalized: { scale: number; bytes: Buffer }[] = [];
    for (const scale of scales) {
      const bytes = await sharp(files[scale] ?? fallback.bytes, {
        limitInputPixels: MAX_INPUT_PIXELS,
      })
        .rotate()
        .resize(width * scale, height * scale, {
          fit,
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        })
        .png()
        .toBuffer();
      normalized.push({ scale, bytes });
    }
    return normalized;
  } catch {
    throw new BadRequestError(UPLOAD_REJECTED);
  }
}

export async function uploadWalletArtwork(
  actorId: number,
  slot: WalletArtworkSlot,
  input: Buffer | Partial<Record<WalletArtworkScale, Buffer>>,
): Promise<WalletSettings> {
  await assertRealOperator(actorId);
  const files = Buffer.isBuffer(input) ? { 1: input } : input;
  const id = randomUUID();
  const sources = artworkSources(slot, files);
  const normalized = await normalizeArtwork(slot, sources, files);
  for (const image of normalized)
    await putObject(`wallet/${id}/${image.scale}.png`, image.bytes, "image/png");
  await withTransaction(async (client) => {
    await ensureWalletSettings(client);
    await client.query(
      `SELECT event_key FROM wallet_settings WHERE event_key = current_edition() FOR UPDATE`,
    );
    await client.query(`INSERT INTO wallet_artwork(id, slot) VALUES ($1,$2)`, [id, slot]);
    await client.query(
      `UPDATE wallet_settings SET artwork=jsonb_set(artwork, ARRAY[$1]::text[], to_jsonb($2::text)) WHERE event_key = current_edition()`,
      [slot, id],
    );
    await audit(client, {
      actorId,
      entityType: "wallet_artwork",
      entityId: id,
      action: "uploaded",
      after: { slot, suppliedScales: sources.map((source) => source.scale) },
    });
    await bumpAllAppleWalletUpdateTags(client);
  });
  await syncWalletSettings();
  return readWalletSettings();
}
export async function resetWalletArtwork(
  actorId: number,
  slot: WalletArtworkSlot,
): Promise<WalletSettings> {
  await assertRealOperator(actorId);
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE wallet_settings SET artwork=artwork-$1 WHERE event_key = current_edition()`,
      [slot],
    );
    await audit(client, {
      actorId,
      entityType: "wallet_settings",
      entityId: 1,
      action: "artwork_reset",
      after: { slot },
    });
    await bumpAllAppleWalletUpdateTags(client);
  });
  await syncWalletSettings();
  return readWalletSettings();
}
