import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  BRAND_FILE_MAX_MB,
  type BrandDrawingType,
  type BrandFontType,
  type BrandSlot,
  brandFilesByPlace,
  brandPlace,
  brandShapeProblem,
} from "@hackos/shared/brand";
import {
  type BrandColors,
  brandColorsUnderDark,
  brandSettingsSchema,
  unreadableBrandPairs,
} from "@hackos/shared/brand-colors";
import { config } from "../../config.js";
import { withoutMetadata } from "../../lib/image-metadata.js";
import { sniffPhoto } from "../../lib/profile-files.js";
import { readFont } from "./font.js";
import { cleanSvg } from "./svg.js";

const MAX_BYTES = BRAND_FILE_MAX_MB * 1024 * 1024;
const SETTINGS = "brand.json";

export interface BrandFile {
  slot: string;
  mimeType: BrandDrawingType | BrandFontType;
  sha256: string;
  bytes: Buffer;
}

export interface DeploymentBrand {
  files: ReadonlyMap<string, BrandFile>;
  /** The ones it has chosen; the templates have a value for the rest. */
  colors: BrandColors;
}

type ReadFile = Pick<BrandFile, "mimeType" | "bytes">;

async function readDrawing(slot: BrandSlot, received: Buffer): Promise<ReadFile> {
  const isPng = sniffPhoto(received)?.ext === "png";
  const drawing = isPng
    ? await withoutMetadata(received).catch(() => {
        throw new Error("is not a readable PNG");
      })
    : cleanSvg(received.toString("utf8"));
  if ("problem" in drawing) {
    throw new Error(
      drawing.problem === "unreadable"
        ? "is not a readable PNG or SVG"
        : "loads something from outside it, or could",
    );
  }
  const { bytes, width, height } = drawing;
  const mimeType = isPng ? "image/png" : "image/svg+xml";
  if (brandShapeProblem(slot, { mimeType, width, height })) {
    throw new Error(`is ${width}x${height}, and its slot is ${slot.width}x${slot.height}`);
  }
  return { mimeType, bytes };
}

async function readTypeface(bytes: Buffer): Promise<ReadFile> {
  const font = await readFont(bytes);
  if ("mimeType" in font) return { mimeType: font.mimeType, bytes };
  throw new Error(
    "missing" in font
      ? `lacks the characters ${font.missing}`
      : "is not a readable TTF or OTF of one weight",
  );
}

async function readBrandFile(key: string, path: string): Promise<BrandFile> {
  if ((await stat(path)).size > MAX_BYTES) throw new Error(`is over ${BRAND_FILE_MAX_MB} MB`);
  const received = await readFile(path);
  const place = brandPlace(key);
  if (!place) throw new Error("has no slot");
  const file =
    place.group === "fonts" ? await readTypeface(received) : await readDrawing(place, received);
  return { slot: key, sha256: createHash("sha256").update(file.bytes).digest("hex"), ...file };
}

function checkColors(colors: BrandColors): void {
  const underDark = brandColorsUnderDark(colors);
  if (underDark.length > 0) throw new Error(`dark must be darker than ${underDark.join(", ")}`);
  const pairs = unreadableBrandPairs(colors);
  if (pairs.length > 0) throw new Error(`texts would be hard to read: ${pairs.join(", ")}`);
}

async function readColors(path: string): Promise<BrandColors> {
  const { colors } = brandSettingsSchema.parse(JSON.parse(await readFile(path, "utf8")));
  checkColors(colors);
  return colors;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Throws with every problem of the folder, so they can be fixed at once. */
async function loadBrand(folder: string): Promise<DeploymentBrand> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter((entry) => entry.isFile())
    .map(({ parentPath, name }) => join(parentPath, name));
  const problems: string[] = [];
  const attempt = async <T>(path: string, read: Promise<T>): Promise<T | null> => {
    try {
      return await read;
    } catch (error) {
      problems.push(`${path}: ${messageOf(error)}`);
      return null;
    }
  };
  const places = Object.entries(brandFilesByPlace(paths));
  const files = await Promise.all(
    places.map(([key, path]) => attempt(path, readBrandFile(key, path))),
  );
  const settings = join(folder, SETTINGS);
  const colors = paths.includes(settings) ? await attempt(settings, readColors(settings)) : {};
  if (problems.length > 0) {
    throw new Error(
      `The brand in ${folder} cannot be used:\n${problems.sort((a, b) => a.localeCompare(b)).join("\n")}`,
    );
  }
  const read = files.flatMap((file) => (file ? [[file.slot, file] as const] : []));
  return { files: new Map(read), colors: colors ?? {} };
}

const loaded = new Map<string, Promise<DeploymentBrand>>();

/** #2138: the brand every piece is drawn with. The deployment chooses its folder (`BRAND_DIR`). */
export function deploymentBrand(): Promise<DeploymentBrand> {
  const folder = resolve(config.BRAND_DIR);
  const brand = loaded.get(folder) ?? loadBrand(folder);
  loaded.set(folder, brand);
  return brand;
}
