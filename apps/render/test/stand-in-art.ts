import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { BRAND_SLOTS, type BrandSlot } from "@hackos/shared/brand";

const PHOTOGRAPHED = ["illustrations.cloud", "illustrations.compassRose"];
const typeOf = ({ key, group }: BrandSlot) =>
  group === "characters" || PHOTOGRAPHED.includes(key) ? "png" : "svg";

/** Where `writeStandInArt` leaves the file of every slot. */
export const standInFiles = (folder: string): Record<string, string> =>
  Object.fromEntries(
    BRAND_SLOTS.map((slot) => [
      slot.key,
      join(folder, slot.group, `${slot.fileName}.${typeOf(slot)}`),
    ]),
  );

/** A brand with a file in every slot, at its size and none of them the real art. */
export async function writeStandInArt(folder: string): Promise<Record<string, string>> {
  const files = standInFiles(folder);
  for (const slot of BRAND_SLOTS) {
    const path = files[slot.key] as string;
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, blank(slot));
  }
  return files;
}

export function blank(slot: BrandSlot): string | Buffer {
  const { width, height } = slot;
  if (typeOf(slot) === "svg") return `<svg viewBox="0 0 ${width} ${height}"></svg>`;
  const header = Buffer.alloc(24);
  header.write("\x89PNG\r\n\x1a\n", "latin1");
  header.writeUInt32BE(width, 16);
  header.writeUInt32BE(height, 20);
  return header;
}
