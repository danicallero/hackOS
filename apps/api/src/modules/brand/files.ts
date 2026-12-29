import { createHash, randomUUID } from "node:crypto";
import {
  BRAND_FILE_MAX_MB,
  BRAND_FONTS,
  type BrandDrawingType,
  type BrandFile,
  type BrandFileList,
  type BrandPlace,
  type BrandSlot,
  brandPlace,
  brandShapeProblem,
} from "@hackos/shared/brand";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { PoolClient } from "pg";
import { pool, type Queryable, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { withoutMetadata } from "../../lib/image-metadata.js";
import {
  deleteReplacedObject,
  readUpload,
  sendProfileObject,
  sniffPhoto,
} from "../../lib/profile-files.js";
import { recordStagedFile } from "../../lib/staged-files.js";
import { getObjectIfPresent, stageObject } from "../../lib/storage.js";
import { BadRequestError, NotFoundError, ServiceUnavailableError } from "../../runtime/errors.js";
import { readFont } from "./font.js";
import { lockBrand } from "./lock.js";
import { cleanSvg } from "./svg.js";

const MAX_BYTES = BRAND_FILE_MAX_MB * 1024 * 1024;

interface FileRow {
  slot: string;
  mime_type: BrandFile["mimeType"];
  size_bytes: number;
  width: number | null;
  height: number | null;
  sha256: string;
  storage_key: string;
  updated_at: Date;
}

const SELECT_FILES = `SELECT slot, mime_type, size_bytes, width, height, sha256, storage_key, updated_at
  FROM edition_brand_files WHERE event_key = current_edition()`;

const present = (row: FileRow): BrandFile => ({
  slot: row.slot,
  mimeType: row.mime_type,
  sizeBytes: row.size_bytes,
  width: row.width,
  height: row.height,
  sha256: row.sha256,
  updatedAt: row.updated_at.toISOString(),
});

export async function listBrandFiles(): Promise<BrandFileList> {
  const { rows } = await pool.query<FileRow>(`${SELECT_FILES} ORDER BY slot`);
  // A slot that a later version of hackOS no longer has.
  return { items: rows.filter(({ slot }) => brandPlace(slot)).map(present) };
}

/** Which of these slots the edition has no file in. */
export async function emptyBrandSlots(db: Queryable, slots: readonly string[]): Promise<string[]> {
  if (slots.length === 0) return [];
  const { rows } = await db.query<{ slot: string }>(
    `SELECT wanted.slot FROM unnest($1::text[]) WITH ORDINALITY AS wanted(slot, position)
      WHERE NOT EXISTS (SELECT 1 FROM edition_brand_files f
                         WHERE f.event_key = current_edition() AND f.slot = wanted.slot)
      ORDER BY wanted.position`,
    [slots],
  );
  return rows.map(({ slot }) => slot);
}

/** The SHA-256 of each font the edition has, by its slot. */
export async function readBrandFonts(db: Queryable): Promise<Record<string, string>> {
  const { rows } = await db.query<FileRow>(`${SELECT_FILES} AND slot = ANY($1::text[])`, [
    BRAND_FONTS.map(({ key }) => key),
  ]);
  return Object.fromEntries(rows.map(({ slot, sha256 }) => [slot, sha256]));
}

/** What a piece is drawn with: the files of these slots, and every font the edition has. */
export const readPieceBrand = (slots: readonly string[]) =>
  readBrandFiles([...slots, ...BRAND_FONTS.map(({ key }) => key)]);

/** The bytes in base64 of the files the edition has in these slots. */
async function readBrandFiles(slots: readonly string[]): Promise<Record<string, string>> {
  const { rows } = await pool.query<FileRow>(`${SELECT_FILES} AND slot = ANY($1::text[])`, [slots]);
  const read = rows.map(async ({ slot, storage_key: key }): Promise<[string, string]> => {
    const object = await getObjectIfPresent(key);
    const bytes = await object?.Body?.transformToString("base64").catch(() => undefined);
    // Someone replaced it a moment ago, or storage failed: the next try reads the new one.
    if (bytes === undefined) throw new ServiceUnavailableError(`Could not read ${slot}`);
    return [slot, bytes];
  });
  return Object.fromEntries(await Promise.all(read));
}

async function findFile(db: Queryable, slot: string): Promise<FileRow | null> {
  const { rows } = await db.query<FileRow>(`${SELECT_FILES} AND slot = $1`, [slot]);
  return rows[0] ?? null;
}

const notFound = () =>
  new NotFoundError("The edition has no file there", { code: ERROR_REASONS.BRAND_FILE_NOT_FOUND });

type ReadFile = Pick<BrandFile, "mimeType" | "width" | "height"> & { bytes: Buffer };
type Drawing = ReadFile & { mimeType: BrandDrawingType; width: number; height: number };

/** By its bytes: the name and the type the browser sends are not trusted. */
async function readDrawing(bytes: Buffer): Promise<Drawing> {
  const unsupported = () =>
    new BadRequestError("The file is not a readable PNG or SVG", {
      code: ERROR_REASONS.BRAND_FILE_UNSUPPORTED,
    });
  if (sniffPhoto(bytes)?.ext === "png") {
    const image = await withoutMetadata(bytes).catch(() => {
      throw unsupported();
    });
    return { mimeType: "image/png", ...image };
  }
  const svg = cleanSvg(bytes.toString("utf8"));
  if ("problem" in svg) {
    if (svg.problem === "unreadable") throw unsupported();
    throw new BadRequestError("The SVG loads something from outside it, or could", {
      code: ERROR_REASONS.BRAND_FILE_REACHES_OUT,
    });
  }
  return { mimeType: "image/svg+xml", ...svg };
}

function assertFits(slot: BrandSlot, drawing: Drawing): void {
  const problem = brandShapeProblem(slot, drawing);
  if (!problem) return;
  const { width, height } = slot;
  throw new BadRequestError(`The drawing does not fit its slot (${problem})`, {
    code:
      problem === "too_small"
        ? ERROR_REASONS.BRAND_FILE_TOO_SMALL
        : ERROR_REASONS.BRAND_FILE_PROPORTIONS,
    width: Math.round(width),
    height: Math.round(height),
  });
}

async function readTypeface(bytes: Buffer): Promise<ReadFile> {
  const font = await readFont(bytes);
  if ("mimeType" in font) return { mimeType: font.mimeType, width: null, height: null, bytes };
  if ("missing" in font) {
    throw new BadRequestError("The font lacks characters", {
      code: ERROR_REASONS.BRAND_FONT_INCOMPLETE,
      characters: font.missing,
    });
  }
  throw new BadRequestError("The file is not a readable TTF or OTF of one weight", {
    code: ERROR_REASONS.BRAND_FONT_UNSUPPORTED,
  });
}

async function readFileFor(place: BrandPlace, bytes: Buffer): Promise<ReadFile> {
  if (place.group === "fonts") return readTypeface(bytes);
  const drawing = await readDrawing(bytes);
  assertFits(place, drawing);
  return drawing;
}

const auditedFile = ({ slot, sha256, size_bytes: sizeBytes }: FileRow) => ({
  ...{ slot, sha256, sizeBytes },
});

async function saveFile(
  client: PoolClient,
  { actorId, slot, storageKey }: { actorId: number; slot: string; storageKey: string },
  { mimeType, width, height, bytes }: ReadFile,
  sha256: string,
) {
  await lockBrand(client);
  const before = await findFile(client, slot);
  if (before?.sha256 === sha256) return { value: { file: before, replaced: null }, isNew: false };
  const { rows } = await client.query<FileRow>(
    `INSERT INTO edition_brand_files (slot, mime_type, size_bytes, width, height, sha256, storage_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (event_key, slot) DO UPDATE SET mime_type = excluded.mime_type,
       size_bytes = excluded.size_bytes, width = excluded.width, height = excluded.height,
       sha256 = excluded.sha256, storage_key = excluded.storage_key
     RETURNING *`,
    [slot, mimeType, bytes.length, width, height, sha256, storageKey],
  );
  const file = rows[0] as FileRow;
  await audit(client, {
    actorId,
    entityType: "brand_file",
    entityId: slot,
    action: before ? "replaced" : "uploaded",
    ...(before && { before: auditedFile(before) }),
    after: auditedFile(file),
  });
  return { value: { file, replaced: before?.storage_key ?? null }, isNew: true };
}

/** The same bytes again change nothing. A piece already made keeps its own file and hashes. */
export async function putBrandFile(
  req: FastifyRequest,
  actorId: number,
  slot: BrandPlace,
): Promise<BrandFile> {
  const { bytes: received } = await readUpload(req, MAX_BYTES);
  const file = await readFileFor(slot, received);
  const sha256 = createHash("sha256").update(file.bytes).digest("hex");
  // Never the address of another version: a render may still be reading that one.
  const storageKey = `brand/${randomUUID()}`;
  const staged = await stageObject(storageKey, file.mimeType, once(file.bytes));
  const { file: saved, replaced } = await recordStagedFile(
    { storageKey, staged },
    {
      record: (client) => saveFile(client, { actorId, slot: slot.key, storageKey }, file, sha256),
      isRecorded: async (client) => {
        await lockBrand(client);
        const { rowCount } = await client.query(
          "SELECT 1 FROM edition_brand_files WHERE storage_key = $1",
          [storageKey],
        );
        return rowCount !== 0;
      },
    },
  );
  req.domainUnchanged = saved.storage_key !== storageKey;
  await deleteReplacedObject(req, replaced);
  return present(saved);
}

async function* once(bytes: Buffer): AsyncGenerator<Buffer> {
  yield bytes;
}

export async function deleteBrandFile(
  req: FastifyRequest,
  actorId: number,
  slot: BrandPlace,
): Promise<void> {
  const removed = await withTransaction(async (client) => {
    await lockBrand(client);
    const before = await findFile(client, slot.key);
    if (!before) throw notFound();
    await client.query(
      "DELETE FROM edition_brand_files WHERE event_key = current_edition() AND slot = $1",
      [slot.key],
    );
    await audit(client, {
      actorId,
      entityType: "brand_file",
      entityId: slot.key,
      action: "deleted",
      before: auditedFile(before),
    });
    return before.storage_key;
  });
  await deleteReplacedObject(req, removed);
}

/** The sandbox keeps an SVG opened by its address from acting as a page of this origin. */
export async function sendBrandFile(reply: FastifyReply, slot: BrandPlace): Promise<FastifyReply> {
  const file = await findFile(pool, slot.key);
  if (!file) throw notFound();
  reply.header(
    "content-security-policy",
    "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
  );
  return sendProfileObject(reply, file.storage_key, {
    contentType: file.mime_type,
    cacheControl: "private, no-store",
  });
}
