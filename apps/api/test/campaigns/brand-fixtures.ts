import { createHash } from "node:crypto";
import { BRAND_SLOTS } from "@hackos/shared/brand";
import { campaignBrandSlots } from "@hackos/shared/campaign-template-brand";
import { pool } from "../../src/db/pool.js";
import { putObject } from "../../src/lib/storage.js";

/** What stands for the drawing in `slot`: the fake render worker opens none. */
export const standInDrawing = (slot: string) => Buffer.from(`<svg>${slot}</svg>`);

/** What a piece without images asks the render worker to draw with. */
export const brandOf = (...[template, piece]: Parameters<typeof campaignBrandSlots>) =>
  Object.fromEntries(
    campaignBrandSlots(template, piece).map((slot) => [
      slot,
      standInDrawing(slot).toString("base64"),
    ]),
  );

const keyOf = (edition: string, slot: string) => `brand-stand-in/${edition}/${slot}`;
const stored = new Map<string, Promise<unknown>>();

/** The bucket keeps its files between tests, so these are only stored once. */
const storeDrawings = (edition: string) =>
  Promise.all(
    BRAND_SLOTS.map(({ key }) =>
      putObject(keyOf(edition, key), standInDrawing(key), "image/svg+xml"),
    ),
  );

/** Gives an edition a file in every slot. */
export async function fillBrand(edition = "default"): Promise<void> {
  if (!stored.has(edition)) stored.set(edition, storeDrawings(edition));
  await stored.get(edition);
  const slots = BRAND_SLOTS.map(({ key }) => key);
  await pool.query(
    `INSERT INTO edition_brand_files
       (event_key, slot, mime_type, size_bytes, width, height, sha256, storage_key)
     SELECT $1, slot, 'image/svg+xml', 100, 100, 100, sha256, storage_key
       FROM unnest($2::text[], $3::text[], $4::text[]) AS f(slot, sha256, storage_key)`,
    [
      edition,
      slots,
      slots.map((slot) => createHash("sha256").update(standInDrawing(slot)).digest("hex")),
      slots.map((slot) => keyOf(edition, slot)),
    ],
  );
}

/** Gives the edition a stand-in typeface, which nobody opens here. */
export async function fillFont(slot: string, edition = "default"): Promise<void> {
  const bytes = standInDrawing(slot);
  await putObject(keyOf(edition, slot), bytes, "font/ttf");
  await pool.query(
    `INSERT INTO edition_brand_files (event_key, slot, mime_type, size_bytes, sha256, storage_key)
     VALUES ($1, $2, 'font/ttf', 100, $3, $4)`,
    [edition, slot, createHash("sha256").update(bytes).digest("hex"), keyOf(edition, slot)],
  );
}

export const emptySlot = (slot: string) =>
  pool.query("DELETE FROM edition_brand_files WHERE slot = $1", [slot]);
