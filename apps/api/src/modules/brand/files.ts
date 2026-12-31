import { BRAND_FONTS, type BrandSlot } from "@hackos/shared/brand";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { FastifyReply } from "fastify";
import { NotFoundError } from "../../runtime/errors.js";
import type { BrandFile, DeploymentBrand } from "./deployment.js";
import { deploymentBrand } from "./deployment.js";

const FONT_KEYS = BRAND_FONTS.map(({ key }) => key);

const filesIn = ({ files }: DeploymentBrand, slots: readonly string[]): BrandFile[] =>
  slots.flatMap((slot) => files.get(slot) ?? []);

/** Which of these slots the brand has no file in. */
export async function emptyBrandSlots(slots: readonly string[]): Promise<string[]> {
  const { files } = await deploymentBrand();
  return slots.filter((slot) => !files.has(slot));
}

export const brandHashes = (files: Iterable<BrandFile>): Record<string, string> =>
  Object.fromEntries(Array.from(files, ({ slot, sha256 }) => [slot, sha256]));

/** The SHA-256 of each font the brand has, by its slot. */
export const brandFontHashes = (brand: DeploymentBrand): Record<string, string> =>
  brandHashes(filesIn(brand, FONT_KEYS));

/** What a piece is drawn with: the colors, the files of these slots and every font, in base64. */
export async function readPieceBrand(slots: readonly string[]) {
  const brand = await deploymentBrand();
  const files = filesIn(brand, [...slots, ...FONT_KEYS]);
  return {
    colors: brand.colors,
    brand: Object.fromEntries(files.map(({ slot, bytes }) => [slot, bytes.toString("base64")])),
  };
}

/** The sandbox keeps an SVG opened by its address from acting as a page of this origin. */
export async function sendBrandFile(reply: FastifyReply, slot: BrandSlot): Promise<FastifyReply> {
  const file = (await deploymentBrand()).files.get(slot.key);
  if (!file) {
    throw new NotFoundError("The brand has no file there", {
      code: ERROR_REASONS.BRAND_FILE_NOT_FOUND,
    });
  }
  return reply
    .header(
      "content-security-policy",
      "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    )
    .header("x-content-type-options", "nosniff")
    .header("cache-control", "private, no-store")
    .type(file.mimeType)
    .send(file.bytes);
}
